import SparkMD5 from 'spark-md5';


import { parseRetryAfter } from './headers.js';
import {
	ApiResponse, AuthorizeResponse, DeleteResponse, ErrorResponse, FileDownloadResponse,
	FileUploadResponse, FileUrlResponse, FullTextStatusResponse, MultiReadResponse,
	MultiWriteResponse, PretendResponse, RawApiResponse, SchemaResponse, SingleReadResponse,
	SingleWriteResponse,
} from './response.js';

const acceptedHeaderNames = {
	authorization: 'Authorization',
	contentType: 'Content-Type',
	ifMatch: 'If-Match',
	ifModifiedSinceVersion: 'If-Modified-Since-Version',
	ifNoneMatch: 'If-None-Match',
	ifUnmodifiedSinceVersion: 'If-Unmodified-Since-Version',
	zoteroAllowedRequest: 'Zotero-Allowed-Request',
	zoteroApiKey: 'Zotero-API-Key',
	zoteroApiVersion: 'Zotero-API-Version',
	zoteroServerID: 'Zotero-Server-ID',
	zoteroWriteToken: 'Zotero-Write-Token',
	zoteroSchemaVersion: 'Zotero-Schema-Version',
};

const queryParamsWithArraySupport = ["tag", "itemTag"];

const queryParamNames = [
	'annotationType',
	'collectionKey',
	'content',
	'direction',
	'format',
	'include',
	'includeTrashed',
	'itemKey',
	'itemQ',
	'itemQMode',
	'itemTag',
	'itemType',
	'limit',
	'linkMode',
	'linkwrap',
	'locale',
	'q',
	'qmode',
	'searchKey',
	'since',
	'sort',
	'start',
	'style',
	'tag',
	'tagType',
];

const filePatchQueryParamNames = [
	'algorithm',
	'upload',
];

const fetchParamNames = [
	'body',
	'cache',
	'credentials',
	'integrity',
	'keepalive',
	'method',
	'mode',
	'priority',
	'redirect',
	'referrer',
	'referrerPolicy',
	'signal',
];

export const resourcesSpecs = [
	//name in resource, name in the url (usually the same, but there are exceptions)
	{name: 'library', urlPart: 'library', isKeyResource: true},
	{name: 'collections', urlPart: 'collections', isKeyResource: true},
	{name: 'searches', urlPart: 'searches', isKeyResource: true},
	{name: 'publications', urlPart: 'publications', isKeyResource: false},
	{name: 'items', urlPart: 'items', isKeyResource: true},
	{name: 'top', urlPart: 'top', isKeyResource: false},
	{name: 'trash', urlPart: 'trash', isKeyResource: false},
	{name: 'tags', urlPart: 'tags', isKeyResource: true},
	{name: 'children', urlPart: 'children', isKeyResource: false},
	{name: 'groups', urlPart: 'groups', isKeyResource: false},
	{name: 'subcollections', urlPart: 'collections', isKeyResource: false},
	{name: 'itemTypes', urlPart: 'itemTypes', isKeyResource: false},
	{name: 'itemFields', urlPart: 'itemFields', isKeyResource: false},
	{name: 'schema', urlPart: 'schema', isKeyResource: false},
	{name: 'creatorFields', urlPart: 'creatorFields', isKeyResource: false},
	{name: 'itemTypeFields', urlPart: 'itemTypeFields', isKeyResource: false},
	{name: 'itemTypeCreatorTypes', urlPart: 'itemTypeCreatorTypes', isKeyResource: false},
	{name: 'template', urlPart: 'items/new', isKeyResource: false},
	{name: 'file', urlPart: 'file', isKeyResource: false},
	{name: 'fileUrl', urlPart: 'file/view/url', isKeyResource: false},
	{name: 'settings', urlPart: 'settings', isKeyResource: true},
	{name: 'deleted', urlPart: 'deleted', isKeyResource: false},
	{name: 'fulltext', urlPart: 'fulltext', isKeyResource: false},
	{name: 'fulltextIndex', urlPart: 'fulltext/index', isKeyResource: false},
	{name: 'verifyKeyAccess', urlPart: 'keys/current', isKeyResource: false},
	{name: 'authorize', urlPart: 'local/authorize', isKeyResource: false},
];

const defaults = {
	apiAuthorityPart: 'api.zotero.org',
	apiPath: '',
	apiScheme: 'https',
	cache: 'default',
	credentials: 'omit',
	format: 'json',
	maxRetryAfter: 30,
	method: 'get',
	mode: 'cors',
	pretend: false,
	redirect: 'follow',
	resource: {},
	retry: 0,
	retryDelay: null,
	uploadRegisterOnly: null,
};

const makeUrlPath = resource => {
	let path = [];

	for (let resourcesSpec of resourcesSpecs) {
		let resourceValue = resource[resourcesSpec.name];
		if (resourcesSpec.name in resource) {
			if (resourcesSpec.name === 'library') {
				if (resourceValue.charAt(0) === 'u') {
					path.push('users', resourceValue.slice(1));
				} else if (resourceValue.charAt(0) === 'g') {
					path.push('groups', resourceValue.slice(1));
				}
			} else {
				path.push(resourcesSpec.urlPart);
				if (resourcesSpec.isKeyResource && resource[resourcesSpec.name]) {
					path.push(resourceValue);
				}
			}
		}
	}
	return path.join('/');
};

const makeUrlQuery = (options, paramNames) => {
	let params = [];
	for (let name of paramNames) {
		if (options[name] != null) {
			if (queryParamsWithArraySupport.includes(name) && Array.isArray(options[name])) {
				params.push(...options[name].map(k => `${name}=${encodeURIComponent(k)}`));
			} else {
				params.push(`${name}=${encodeURIComponent(options[name])}`);
			}
		}
	}
	return params.length ? '?' + params.join('&') : '';
};

const makeHeaders = (options, headerNames) => {
	let headers = {};
	for (let header of Object.keys(headerNames)) {
		if (header in options) {
			headers[headerNames[header]] = options[header];
		}
	}
	return headers;
}

const hasDefinedKey = (object, key) => {
	return key in object && object[key] !== null && typeof (object[key]) !== 'undefined';
}

const throwErrorResponse = async (rawResponse, options, requestDesc) => {
	let clonedRawResponse = rawResponse.clone();
	let reason = await clonedRawResponse.text();
	throw new ErrorResponse(`${requestDesc}${rawResponse.status}: ${rawResponse.statusText}`, reason, rawResponse, options);
}

const maxBackoffDelay = 60;

const isTransientFailure = response => response.status === 408 || response.status >= 500;
const isRetryAfterStatus = response => response.status === 429 || response.status === 503;
const getAbortReason = signal => signal.reason ?? new DOMException('This operation was aborted', 'AbortError');

const sleep = (seconds, signal) => new Promise((resolve, reject) => {
	if (signal?.aborted) {
		reject(getAbortReason(signal));
		return;
	}
	const onAbort = () => {
		clearTimeout(timeout);
		reject(getAbortReason(signal));
	};
	const timeout = setTimeout(() => {
		signal?.removeEventListener('abort', onAbort);
		resolve();
	}, seconds * 1000);
	signal?.addEventListener('abort', onAbort, {once: true});
});

const fetchWithRetry = async (url, fetchConfig, options, {retryTransientFailures = true} = {}) => {
	const maxRetryAfter = options.maxRetryAfter ?? defaults.maxRetryAfter;
	let backoffDelay = typeof (options.retryDelay) === 'number' ? options.retryDelay : 1;
	let rawResponse = await fetch(url, fetchConfig);

	for (let retries = 0; retries < options.retry; retries++) {
		const retryAfter = isRetryAfterStatus(rawResponse)
			? parseRetryAfter(rawResponse.headers.get('Retry-After'))
			: null;
		let delay;
		if (retryAfter !== null) {
			if (retryAfter > maxRetryAfter) {
				break;
			}
			delay = retryAfter;
		} else if (retryTransientFailures && isTransientFailure(rawResponse)) {
			delay = backoffDelay;
			if (typeof (options.retryDelay) !== 'number') {
				backoffDelay = Math.min(backoffDelay * 2, maxBackoffDelay);
			}
		} else {
			break;
		}
		await sleep(delay, options.signal);
		options.retryCount++;
		rawResponse = await fetch(url, fetchConfig);
	}
	return rawResponse;
};

/**
 * Executes request and returns a response. Not meant to be called directly, instead use {@link
   module:zotero-api-client~api}.
 * @param {Object} config - Configuration object
 * @param {String} config.apiScheme - Scheme part of the API URL
 * @param {String} config.apiAuthorityPart - Authority part of the API URL
 * @param {String} config.apiPath - Path part of the API URL
 * @param {String} config.authorization - 'Authorization' header
 * @param {Number} config.zoteroApiVersion - 'Zotero-API-Version' header. Optional.
 * @param {String} config.zoteroServerID - 'Zotero-Server-ID' header. Used with the local API only
 * @param {String} config.zoteroAllowedRequest - 'Zotero-Allowed-Request' header. Used with the local API only; Zotero's local server drops requests that carry a browser-like user agent (or an Origin header) unless this header is present
 * @param {String} config.zoteroWriteToken - 'Zotero-Write-Token' header
 * @param {String} config.ifModifiedSinceVersion - 'If-Modified-Since-Version' header
 * @param {String} config.ifUnmodifiedSinceVersion - 'If-Unmodified-Since-Version' header
 * @param {String} config.contentType - 'Content-Type' header
 * @param {String} config.collectionKey - 'collectionKey' query argument
 * @param {String} config.content - 'content' query argument
 * @param {String} config.direction - 'direction' query argument
 * @param {String} config.format - 'format' query argument
 * @param {String} config.include - 'include' query argument
 * @param {String} config.includeTrashed - 'includeTrashed' query argument
 * @param {String} config.itemKey - 'itemKey' query argument
 * @param {String} config.itemQ - 'itemQ' query argument
 * @param {String} config.itemQMode - 'itemQMode' query argument
 * @param {String|String[]} config.itemTag - 'itemTag' query argument
 * @param {String} config.itemType - 'itemType' query argument
 * @param {Number} config.limit - 'limit' query argument
 * @param {String} config.linkMode - 'linkMode' query argument
 * @param {String} config.linkwrap - 'linkwrap' query argument
 * @param {String} config.locale - 'locale' query argument
 * @param {String} config.q - 'q' query argument
 * @param {String} config.qmode - 'qmode' query argument
 * @param {String} config.searchKey - 'searchKey' query argument
 * @param {Number} config.since - 'since' query argument
 * @param {String} config.sort - 'sort' query argument
 * @param {Number} config.start - 'start' query argument
 * @param {String} config.style - 'style' query argument
 * @param {String|String[]} config.tag - 'tag' query argument
 * @param {Number} config.tagType - 'tagType' query argument. 0 for manual tags, 1 for automatic tags
 * @param {Boolean} config.pretend - triggers pretend mode where fetch request is prepared and returned without execution
 * @param {String} config.resource.top - use 'top' resource
 * @param {String} config.resource.trash - use 'trash' resource
 * @param {String} config.resource.children - use 'children' resource
 * @param {String} config.resource.groups - use 'groups' resource
 * @param {String} config.resource.itemTypes - use 'itemTypes' resource
 * @param {String} config.resource.itemFields - use 'itemFields' resource
 * @param {String} config.resource.creatorFields - use 'creatorFields' resource
 * @param {String} config.resource.itemTypeFields - use 'itemTypeFields' resource
 * @param {String} config.resource.itemTypeCreatorTypes - use 'itemTypeCreatorTypes' resource
 * @param {String} config.resource.library - use 'library' resource
 * @param {String} config.resource.collections - use 'collections' resource
 * @param {String} config.resource.items - use 'items' resource
 * @param {String} config.resource.searches - use 'searches' resource
 * @param {String} config.resource.tags - use 'tags' resource
 * @param {String} config.resource.template - use 'template' resource
 * @param {String} config.resource.authorize - use 'authorize' resource. Local API only
 * @param {String} config.resource.fulltext - use 'fulltext' resource
 * @param {String} config.method - forwarded to fetch()
 * @param {String} config.body - forwarded to fetch()
 * @param {String} config.appName - name of the calling application, used to construct the body of a local API authorization request. Local API only. Incompatible with "body"
 * @param {String} config.mode - forwarded to fetch()
 * @param {String} config.cache - forwarded to fetch()
 * @param {String} config.credentials - forwarded to fetch()
 * @param {Boolean} config.uploadRegisterOnly - this file upload should only perform stage 1
 * @param {Number} config.retry - retry this many times after transient error or a 429/503 response with a "Retry-After" header. In a file upload, each request to the API has its own allowance, and the partial upload and upload registration requests are only retried for "Retry-After"
 * @param {Number} config.retryDelay - wait this many seconds before retry. If not set an exponential backoff algorithm will be used, waiting at most 60 seconds between attempts. Not used when the response specifies "Retry-After"
 * @param {Number} config.maxRetryAfter - longest "Retry-After" delay, in seconds, to wait before retrying. A request asking for a longer delay fails without retrying. Defaults to 30
 *
 * @return {Promise} Returns a Promise that will eventually return a response object
 * @throws {Error} If options specify impossible configuration
 * @throws {ErrorResponse} If API responds with a non-ok response
 * @memberof module:zotero-api-client
 * @inner
 */
const request = async config => {
	let response;

	if ('response' in config && config.response) {
		return config;
	}

	const options = {...defaults, ...config};

	if (hasDefinedKey(options, 'body') && (hasDefinedKey(options, 'file') || hasDefinedKey(options, 'oldFile'))) {
		throw new Error('Cannot use both "file" and "body" in a single request.');
	}

	if (hasDefinedKey(options, 'body') && hasDefinedKey(options, 'appName')) {
		throw new Error('Cannot use both "appName" and "body" in a single request.');
	}

	if (['POST', 'PUT', 'PATCH'].includes(options.method.toUpperCase()) && !('contentType' in config)) {
		options.contentType = 'application/json';
	}

	if (hasDefinedKey(options, 'filePatch')) {
		// for partial file upload api uses patch(), however first request (file authorisation) still uses POST
		options.method = 'POST';
	}

	const headers = makeHeaders(options, acceptedHeaderNames);
	const path = makeUrlPath(options.resource);
	const query = makeUrlQuery(options, queryParamNames);
	const url = `${options.apiScheme}://${options.apiAuthorityPart}/${options.apiPath}${path}${query}`;
	const fetchConfig = {};

	for (let param of fetchParamNames) {
		if (param === 'body' && hasDefinedKey(options, param)) {
			fetchConfig[param] = JSON.stringify(options[param]);
		} else {
			fetchConfig[param] = options[param];
		}
	}

	let fileUploadData = {};
	// process the request for file upload authorisation request
	if ((hasDefinedKey(options, 'filePatch') || hasDefinedKey(options, 'file')) && hasDefinedKey(options, 'fileName')) {
		let fileName = options.fileName;
		let mtime = options.mtime ?? Date.now();
		let fileSize = options.file.byteLength;
		if (hasDefinedKey(options, 'zipFilename')) {
			let zipMD5 = SparkMD5.ArrayBuffer.hash(options.file);
			let md5sum = options.md5sum;
			fileUploadData = {fileName, md5sum, mtime, fileSize};
			fetchConfig['body'] = `md5=${md5sum}&filename=${encodeURIComponent(fileName)}&filesize=${fileSize}&mtime=${mtime}&zipMD5=${zipMD5}&zipFilename=${encodeURIComponent(options.zipFilename)}`;
		} else {
			let md5sum = SparkMD5.ArrayBuffer.hash(options.file);
			fileUploadData = {fileName, md5sum, mtime, fileSize};
			fetchConfig['body'] = `md5=${md5sum}&filename=${encodeURIComponent(fileName)}&filesize=${fileSize}&mtime=${mtime}`;
		}
	}

	if (options.uploadRegisterOnly === true) {
		const {fileName, fileSize, md5sum, mtime, zipMD5, zipFilename} = options;
		fileUploadData = {fileName, md5sum, mtime, fileSize};
		let body = `md5=${md5sum}&filename=${encodeURIComponent(fileName)}&filesize=${fileSize}&mtime=${mtime}`;
		if (zipMD5 && zipFilename) {
			body += `&zipMD5=${zipMD5}&zipFilename=${encodeURIComponent(zipFilename)}`;
		}
		fetchConfig['body'] = body;
	}

	// process the request for local API authorization
	if (hasDefinedKey(options, 'appName')) {
		fetchConfig['body'] = JSON.stringify({appName: options.appName});
	}

	// checking against access-control-allow-methods seems to be case-sensitive
	fetchConfig.method = fetchConfig.method.toUpperCase();
	fetchConfig.headers = headers;

	options.retryCount = 0;
	if (options.pretend) {
		const response = new PretendResponse({url, fetchConfig}, options, null);
		return {response, ...config, source: 'request'};
	}

	const rawResponse = await fetchWithRetry(url, fetchConfig, options);

	if (((hasDefinedKey(options, 'file') || hasDefinedKey(options, 'filePatch')) && hasDefinedKey(options, 'fileName')) || options.uploadRegisterOnly === true) {
		if (rawResponse.ok) {
			let authData = await rawResponse.json();
			if ('exists' in authData && authData.exists) {
				response = new FileUploadResponse({...fileUploadData, ...authData}, options, rawResponse);
			} else {
				if (options.uploadRegisterOnly === true) {
					throw new ErrorResponse(
						'API did not recognize provided file meta.',
						'Attempted to register existing file, but API did not recognize provided file meta.',
						rawResponse, options
					);
				}
				let uploadResponse, isUploadSuccessful, registerResponse;
				if (hasDefinedKey(options, 'filePatch')) {
					const uploadQuery = makeUrlQuery({
						...options,
						upload: authData.uploadKey
					}, filePatchQueryParamNames);
					const uploadUrl = `${options.apiScheme}://${options.apiAuthorityPart}/${options.apiPath}${path}${uploadQuery}`;

					delete fetchConfig.headers['Content-Type'];
					// upload file patch request
					uploadResponse = await fetchWithRetry(uploadUrl, {
						...fetchConfig,
						method: 'PATCH',
						body: options.filePatch,
					}, options, {retryTransientFailures: false});
					isUploadSuccessful = uploadResponse.status === 204;
				} else {
					const encoder = new TextEncoder();
					let prefix = encoder.encode(authData.prefix);
					let suffix = encoder.encode(authData.suffix);
					let body = new Uint8Array(prefix.byteLength + options.file.byteLength + suffix.byteLength);
					body.set(prefix, 0);
					body.set(new Uint8Array(options.file), prefix.byteLength);
					body.set(suffix, prefix.byteLength + options.file.byteLength);

					// full file upload request
					uploadResponse = await fetch(authData.url, {
						headers: {
							[acceptedHeaderNames['contentType']]: authData.contentType,
						},
						method: 'POST',
						body: body.buffer
					});
					isUploadSuccessful = uploadResponse.status === 201;

					if (isUploadSuccessful) {
						// register file request
						registerResponse = await fetchWithRetry(url, {
							...fetchConfig,
							body: `upload=${authData.uploadKey}`
						}, options, {retryTransientFailures: false});
						if (!registerResponse.ok) {
							return await throwErrorResponse(registerResponse, options, 'Upload stage 3: ');
						}
					}
				}

				if (isUploadSuccessful) {
					response = new FileUploadResponse(fileUploadData, options, rawResponse, uploadResponse, registerResponse);
				} else {
					return await throwErrorResponse(uploadResponse, options, 'Upload stage 2: ');
				}
			}
		} else {
			return await throwErrorResponse(rawResponse, options, 'Upload stage 1: ');
		}
	} else {
		if (rawResponse.status < 200 || rawResponse.status >= 400) {
			return await throwErrorResponse(rawResponse, options, '');
		}

		let content;

		if (options.format === 'json') {
			try {
				content = await rawResponse.json();
			} catch {
				content = null;
			}
			switch (options.method.toUpperCase()) {
				case 'GET':
				default:
					if ('fulltextIndex' in options.resource) {
						response = new FullTextStatusResponse(content, options, rawResponse);
					} else if ('library' in options.resource) {
						if (content && Array.isArray(content)) {
							response = new MultiReadResponse(content, options, rawResponse);
						} else {
							response = new SingleReadResponse(content, options, rawResponse);
						}
					} else if ('schema' in options.resource) {
						response = new SchemaResponse(content, options, rawResponse);
					} else {
						response = new ApiResponse(content, options, rawResponse);
					}
					break;
				case 'POST':
				case 'PUT':
				case 'PATCH':
					if ('authorize' in options.resource) {
						response = new AuthorizeResponse(content, options, rawResponse);
					} else if (content && typeof content === 'object' && 'success' in content) {
						response = new MultiWriteResponse(content, options, rawResponse);
					} else {
						response = new SingleWriteResponse(content, options, rawResponse);
					}
					break
				case 'DELETE':
					response = new DeleteResponse(content, options, rawResponse);
					break
			}
		} else {
			if ('file' in options.resource && options.method.toUpperCase() === 'GET') {
				let rawData = await rawResponse.arrayBuffer();
				response = new FileDownloadResponse(rawData, options, rawResponse);
			} else if ('fileUrl' in options.resource && options.method.toUpperCase() === 'GET') {
				const url = await rawResponse.text();
				response = new FileUrlResponse(url.replace(/\n/g, '').trim(), options, rawResponse);
			} else {
				response = new RawApiResponse(rawResponse, options);
			}
		}
	}

	return {
		...config,
		source: 'request',
		response
	};
};

export default request;
