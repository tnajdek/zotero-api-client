import { describe, it, beforeEach } from 'node:test';
import {assert} from 'chai';
import _api from '../src/api.js';
import _request from '../src/request.js';

const KEY = 'LOREM';
const LIBRARY_KEY = 'u123456';
const ITEM_KEY = 'IITTEEMM';
const COLLECTION_KEY = 'CCOOLLEE';
const SEARCH_KEY = 'SEARCH_KEY';
const SETTING_KEY = 'SETTING_KEY';
const URL_ENCODED_TAGS = 'URL_ENCODED_TAGS';
const FILE = Uint8ClampedArray.from('lorem ipsum'.split('').map(e => e.charCodeAt(0))).buffer;
const NEW_FILE = Uint8ClampedArray.from('lorem dolot ipsum'.split('').map(e => e.charCodeAt(0))).buffer;
const PATCH = new Uint8Array(16);
const FILE_NAME = 'test.txt';
const MD5 = '9edb2ca32f7b57662acbc112a80cc59d';
const ZIP_MD5 = 'aabbccddeeff00112233445566778899';
const ZIP_FILENAME = 'IITTEEMM.zip';

describe('Zotero Api Client', () => {
	let lrc;
	// mock api so it never calls request(), instead
	// entire config is placed into lrc variable
	const mockRequest = async opts => {
		// console.log('mockRequest', { opts });
		lrc = opts;
		return {
			...opts,
			response: 'response' in opts && opts.response || null
		};
	};
	const api = _api(null, {executors: [mockRequest]}).api;

	beforeEach(() => {
		lrc = null;
	});

	describe('Accepts request parameters', () => {
		it('accepts api key', () => {
			const request = api(KEY).getConfig();
			assert.equal(request.zoteroApiKey, KEY);
		});

		it('accepts api key and optional config', () => {
			const request = api(KEY, {
				apiAuthorityPart: 'some-other-api.zotero.org',
				apiPath: 'some-other-path/',
				apiScheme: 'app',
			}).getConfig();
			assert.equal(request.zoteroApiKey, KEY);
			assert.equal(request.apiAuthorityPart, 'some-other-api.zotero.org');
			assert.equal(request.apiPath, 'some-other-path/');
			assert.equal(request.apiScheme, 'app');
		});

		it('should correct apiPath missing a trailing slash', () => {
			const request = api(KEY, {
				apiPath: 'some-other-path'
			}).getConfig();
			assert.equal(request.apiPath, 'some-other-path/');
		});

		it('should correct apiPath begining with a slash', () => {
			const request = api(KEY, {
				apiPath: '/some-other-path'
			}).getConfig();
			assert.equal(request.apiPath, 'some-other-path/');
		});

		it('should correct apiScheme ', () => {
			const request = api(KEY, {
				apiScheme: 'app://'
			}).getConfig();
			assert.equal(request.apiScheme, 'app');
		});

		it('rejects invalid apiScheme', () => {
			assert.throws(() => {
				api(KEY, {apiScheme: 'h$$p'});
			}, 'apiScheme can only contain alphanumeric characters, plus (+), minus (-), and dot (.)');
		});

		it('allows configuration via multiple api() calls', () => {
			const request = api(KEY).api(null, {
				apiAuthorityPart: 'some-other-api.zotero.org',
				retry: 3,
				retryDelay: 2,
				maxRetryAfter: 60,
			}).api().api().getConfig();
			assert.equal(request.zoteroApiKey, KEY);
			assert.equal(request.apiAuthorityPart, 'some-other-api.zotero.org');
			assert.equal(request.retry, 3);
			assert.equal(request.retryDelay, 2);
			assert.equal(request.maxRetryAfter, 60);
		});

		it('allows independendly configured clients', () => {
			const myapi = api(KEY).api;
			const request1 = myapi().library('user', 1);
			const request2 = myapi().library('user', 2);
			assert.equal(request1.getConfig().zoteroApiKey, KEY);
			assert.equal(request1.getConfig().resource.library, 'u1');
			assert.equal(request2.getConfig().zoteroApiKey, KEY);
			assert.equal(request2.getConfig().resource.library, 'u2');
		});

		it('allows unauthorised requests', () => {
			const request = api().getConfig();
			assert.notProperty(request, 'authorization');
			assert.notProperty(request, 'zoteroApiKey');
		});

		it('constructs user library key', () => {
			const request = api(KEY).library('user', 111).getConfig();
			assert.equal(request.resource.library, 'u111');
		});

		it('constructs group library key', () => {
			const request = api(KEY).library('group', 111).getConfig();
			assert.equal(request.resource.library, 'g111');
		});

		it('convert version() to a relevant header', () => {
			api(KEY).library(LIBRARY_KEY).items('AABBCCDD').version(42).get();
			assert.equal(lrc.ifModifiedSinceVersion, 42);

			api(KEY).library(LIBRARY_KEY).items().version(42).post([]);
			assert.equal(lrc.ifUnmodifiedSinceVersion, 42);
			api(KEY).library(LIBRARY_KEY).items().version(0).post([]);
			assert.equal(lrc.ifUnmodifiedSinceVersion, 0);

			api(KEY).library(LIBRARY_KEY).items('AABBCCDD').version(42).put({});
			assert.equal(lrc.ifUnmodifiedSinceVersion, 42);

			api(KEY).library(LIBRARY_KEY).items('AABBCCDD').version(42).patch({});
			assert.equal(lrc.ifUnmodifiedSinceVersion, 42);

			api(KEY).library(LIBRARY_KEY).items('AABBCCDD').version(42).delete();
			assert.equal(lrc.ifUnmodifiedSinceVersion, 42);
		});

		it('convert apiVersion() to a Zotero-API-Version config key', () => {
			api(KEY).library(LIBRARY_KEY).items().apiVersion(3).get();
			assert.equal(lrc.zoteroApiVersion, 3);
		});

		it('does not request a specific API version unless apiVersion() is used', () => {
			api(KEY).library(LIBRARY_KEY).items().get();
			assert.notProperty(lrc, 'zoteroApiVersion');
		});

		it('convert serverID() to a Zotero-Server-ID config key', () => {
			api(KEY).library(LIBRARY_KEY).items().serverID('4X1XABCD').get();
			assert.equal(lrc.zoteroServerID, '4X1XABCD');
		});

		it('does not send a server ID unless serverID() is used', () => {
			api(KEY).library(LIBRARY_KEY).items().get();
			assert.notProperty(lrc, 'zoteroServerID');
		});

	});

	describe('Construct get requests', () => {
		it('accepts api key', () => {
			const request = api(KEY).getConfig();
			assert.equal(request.zoteroApiKey, KEY);
		});

		it('handles api.library.items.get', () => {
			api(KEY).library(LIBRARY_KEY).items().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
		});

		it('handles api.library.items.top.get', () => {
			api(KEY).library(LIBRARY_KEY).items().top().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
			assert.isNull(lrc.resource.top);
		});

		it('handles api.library.items.trash.get', () => {
			api(KEY).library(LIBRARY_KEY).items().trash().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
			assert.isNull(lrc.resource.trash);
		});

		it('handles api.library.items(I).get', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
		});

		it('handles api.library.publications().items().get', () => {
			api(KEY).library(LIBRARY_KEY).publications().items().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
			assert.isNull(lrc.resource.publications);
		});

		it('handles api.library.items(I).children.get', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).children().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.children);
		});

		it('handles api.library.items(I).tags.get', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).tags().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.tags);
		});

		it('handles api.library.collections.get', () => {
			api(KEY).library(LIBRARY_KEY).collections().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.collections);
		});

		it('handles api.library.collections(C).subcollections.get', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).subcollections().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.isNull(lrc.resource.subcollections);
		});

		it('handles api.library.collections.top.get', () => {
			api(KEY).library(LIBRARY_KEY).collections().top().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.collections);
			assert.isNull(lrc.resource.top);
		});


		it('handles api.library.collections(C).get', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
		});

		it('handles api.library.collections(C).items.get', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).items().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.isNull(lrc.resource.items);
		});

		it('handles api.library.collections(C).items.get', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).items().top().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.isNull(lrc.resource.items);
			assert.isNull(lrc.resource.top);
		});

		it('handles api.library.collections(C).tags.get', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).tags().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.isNull(lrc.resource.tags);
		});

		it('handles api.library.collections(C).tags.get', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).tags().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.isNull(lrc.resource.tags);
		});

		it('handles api.library.searches.get', () => {
			api(KEY).library(LIBRARY_KEY).searches().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.searches);
		});

		it('handles api.library.searches(S).get', () => {
			api(KEY).library(LIBRARY_KEY).searches(SEARCH_KEY).get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.searches, SEARCH_KEY);
		});

		it('handles api.library.local.searches(S).items.get', () => {
			api(KEY).library(LIBRARY_KEY).local().searches(SEARCH_KEY).items().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.local);
			assert.equal(lrc.resource.searches, SEARCH_KEY);
			assert.isNull(lrc.resource.items);
		});

		it('handles api.library.tags().get', () => {
			api(KEY).library(LIBRARY_KEY).tags().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.tags);
		});

		it('handles api.library.tags().get', () => {
			api(KEY).library(LIBRARY_KEY).tags(URL_ENCODED_TAGS).get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.tags, URL_ENCODED_TAGS);
		});

		it('handles api.library.settings().get', () => {
			api(KEY).library(LIBRARY_KEY).settings().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.settings);
		});

		it('handles api.library.settings(KEY).get', () => {
			api(KEY).library(LIBRARY_KEY).settings(SETTING_KEY).get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.settings, SETTING_KEY);
		});

		it('handles api.library.groups().get', () => {
			api(KEY).library(LIBRARY_KEY).groups().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.groups);
		});

		it('handles api.library.collections(C).items().top().tags().get', () => {
			api(KEY)
				.library(LIBRARY_KEY)
				.collections(COLLECTION_KEY)
				.items()
				.tags()
				.get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.isNull(lrc.resource.items);
			assert.isNull(lrc.resource.tags);
		});

		it('handles api.library.deleted()', () => {
			api(KEY)
				.library(LIBRARY_KEY)
				.deleted(42)
				.get();

			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.deleted);
			assert.equal(lrc.since, 42);
		});
	});

	describe('Construct write requests', () => {
		it('handles api.library.items().post([I1b, I2b])', () => {
			let body = [{key: 'ITEM1111'}, {key: 'ITEM2222'}];
			api(KEY).library(LIBRARY_KEY).items().post(body);
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.items(I1).put(I1b)', () => {
			let body = {key: 'ITEM1111', thing: 'updated'};
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).put(body);
			assert.equal(lrc.method, 'put');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.items(I1).fulltext().put(FT)', () => {
			let body = {content: 'Lorem ipsum', indexedChars: 11, totalChars: 11};
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).fulltext().put(body);
			assert.equal(lrc.method, 'put');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.fulltext);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.fulltext().post([FT1, FT2])', () => {
			let body = [{key: 'ITEM1111', content: 'Lorem'}, {key: 'ITEM2222', content: 'Ipsum'}];
			api(KEY).library(LIBRARY_KEY).fulltext().post(body, { format: 'versions' });
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.fulltext);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.items(I1).patch(I1pb)', () => {
			let body = {key: 'ITEM1111', thing: 'updated'};
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).patch(body);
			assert.equal(lrc.method, 'patch');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.items(I1).delete()', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).delete();
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
		});

		it('handles api.library.items().delete([I1, I2])', () => {
			let keysToDelete = ['ITEM1111', 'ITEM2222'];
			api(KEY).library(LIBRARY_KEY).items().delete(keysToDelete);
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
			assert.deepEqual(lrc.itemKey.sort(), keysToDelete.sort())
		});

		it('handles api.library.collections().post([C1b, C2b])', () => {
			let body = [{key: 'COLLECT1'}, {key: 'COLLECT2'}];
			api(KEY).library(LIBRARY_KEY).collections().post(body);
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.collections);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.collections(C1).put(C1b)', () => {
			let body = {key: 'COLLECT1', thing: 'updated'};
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).put(body);
			assert.equal(lrc.method, 'put');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.collections(C1).delete()', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).delete();
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
		});

		it('handles api.library.collections().delete([C1, C2])', () => {
			let keysToDelete = ['COLLECT1', 'COLLECT2'];
			api(KEY).library(LIBRARY_KEY).collections().delete(keysToDelete);
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.collections);
			assert.deepEqual(lrc.collectionKey.sort(), keysToDelete.sort())
		});

		it('handles api.library.searches.post([S1b, S2b])', () => {
			let body = [{key: 'SEARCH11'}, {key: 'SEARCH22'}];
			api(KEY).library(LIBRARY_KEY).searches().post(body);
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.searches);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.searches().delete([S1, S2])', () => {
			let keysToDelete = ['SEARCH11', 'SEARCH22'];
			api(KEY).library(LIBRARY_KEY).searches().delete(keysToDelete);
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.searches);
			assert.deepEqual(lrc.searchKey.sort(), keysToDelete.sort())
		});

		it('handles api.library.tags().delete([T1, T2])', () => {
			let keysToDelete = ['TTAAGG11', 'TTAAGG22'];
			api(KEY).library(LIBRARY_KEY).tags().delete(keysToDelete);
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.tags);
			assert.equal(lrc.tag, 'TTAAGG11 || TTAAGG22');
		});

		it('handles api.library.settings().post(SE1)', () => {
			const body = {
				tagColors: {
					value: [{
						name: "test-tag",
						color: "#FFC0CB"
					}]
				}
			};
			api(KEY).library(LIBRARY_KEY).settings().post(body);
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.settings);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.settings(KEY).put', () => {
			const body = {value: "foobar"};
			api(KEY).library(LIBRARY_KEY).settings(SETTING_KEY).put(body);
			assert.equal(lrc.method, 'put');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.settings, SETTING_KEY);
			assert.deepEqual(lrc.body, body);
		});

		it('handles api.library.settings(KEY).delete', () => {
			api(KEY).library(LIBRARY_KEY).settings(SETTING_KEY).delete();
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.settings, SETTING_KEY);
			assert.isUndefined(lrc.body);
		});

	});

	describe('Construct attachment requests', () => {
		it('handles api.library.items(I).attachment(Fname, F).post() to upload new file', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).attachment(FILE_NAME, FILE).post();
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.file);
			assert.equal(lrc.file.byteLength, FILE.byteLength);
			assert.equal(lrc.fileName, FILE_NAME);
			assert.equal(lrc.ifNoneMatch, '*');
			assert.equal(lrc.contentType, 'application/x-www-form-urlencoded');
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.body);
		});

		it('handles api.library.items(I).attachment(Fname, F, mtime, OLD_MD5).post() to update file by performing full upload', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).attachment(FILE_NAME, FILE, null, MD5).post();
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.file);
			assert.equal(lrc.file.byteLength, FILE.byteLength);
			assert.equal(lrc.fileName, FILE_NAME);
			assert.equal(lrc.ifMatch, MD5);
			assert.equal(lrc.contentType, 'application/x-www-form-urlencoded');
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.body);
		});

		it('handles api.library.items(I).attachment(Fname, F, mtime, OLD_MD5, FILE_PATCH, ALG).patch() to update file by performing partial upload', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).attachment(FILE_NAME, NEW_FILE, null, MD5, PATCH, 'xdelta').patch();
			assert.equal(lrc.method, 'patch');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.file);
			assert.equal(lrc.fileName, FILE_NAME);
			assert.equal(lrc.ifMatch, MD5);
			assert.equal(lrc.algorithm, 'xdelta');
			assert.equal(lrc.filePatch.byteLength, PATCH.byteLength);
			assert.equal(lrc.file.byteLength, NEW_FILE.byteLength);
			assert.equal(lrc.contentType, 'application/x-www-form-urlencoded');
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.body);
		});

		it('handles api.library.items(I).attachment(Fname, F, mtime, OLD_MD5, undefined, undefined, ZIP_FILENAME).post() to full-upload a zip wrapper', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY)
				.attachment(FILE_NAME, FILE, null, MD5, undefined, undefined, ZIP_FILENAME)
				.post();
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.file);
			assert.equal(lrc.file.byteLength, FILE.byteLength);
			assert.equal(lrc.fileName, FILE_NAME);
			assert.equal(lrc.ifMatch, MD5);
			assert.equal(lrc.md5sum, MD5);
			assert.equal(lrc.zipFilename, ZIP_FILENAME);
			assert.equal(lrc.contentType, 'application/x-www-form-urlencoded');
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.body);
			assert.isUndefined(lrc.filePatch);
			assert.isUndefined(lrc.algorithm);
		});

		it('handles api.library.items(I).attachment().get()', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).attachment().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.file);
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.fileName);
			assert.isUndefined(lrc.file);
		});

		it('handles api.library.items(I).attachmentUrl().get()', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).attachmentUrl().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.fileUrl);
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.fileName);
			assert.isUndefined(lrc.file);
		});

		it('handles api.library.fulltextStatus().get()', () => {
			api(KEY).library(LIBRARY_KEY).fulltextStatus().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.fulltextIndex);
		});

		it('handles api.library(group, ID).fulltextStatus().get()', () => {
			api(KEY).library('group', 123).fulltextStatus().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, 'g123');
			assert.isNull(lrc.resource.fulltextIndex);
		});

		it('handles api.library.items(I).fulltext().get()', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).fulltext().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.fulltext);
		});

		it('handles api.library.fulltext().get({ since })', () => {
			api(KEY).library(LIBRARY_KEY).fulltext().get({ since: 42, format: 'versions' });
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.fulltext);
			assert.equal(lrc.since, 42);
		});

		it('handles api.library.items(I).registerAttachment(FName, FSize, Fmtime, Fmd5sum).post()', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).registerAttachment(FILE_NAME, 11, 22, MD5).post();
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.file);
			assert.equal(lrc.fileName, FILE_NAME);
			assert.equal(lrc.fileSize, 11);
			assert.equal(lrc.mtime, 22);
			assert.equal(lrc.md5sum, MD5);
			assert.equal(lrc.uploadRegisterOnly, true);
			assert.equal(lrc.ifMatch, MD5);
			assert.equal(lrc.contentType, 'application/x-www-form-urlencoded');
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.body);
		});

		it('handles api.library.items(I).registerAttachment(FName, FSize, Fmtime, Fmd5sum, ZIP_MD5, ZIP_FILENAME).post()', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY)
				.registerAttachment(FILE_NAME, 11, 22, MD5, ZIP_MD5, ZIP_FILENAME)
				.post();
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.isNull(lrc.resource.file);
			assert.equal(lrc.fileName, FILE_NAME);
			assert.equal(lrc.fileSize, 11);
			assert.equal(lrc.mtime, 22);
			assert.equal(lrc.md5sum, MD5);
			assert.equal(lrc.uploadRegisterOnly, true);
			assert.equal(lrc.ifMatch, MD5);
			assert.equal(lrc.contentType, 'application/x-www-form-urlencoded');
			assert.isNull(lrc.format);
			assert.isUndefined(lrc.body);
			assert.equal(lrc.zipMD5, ZIP_MD5);
			assert.equal(lrc.zipFilename, ZIP_FILENAME);
		});
	});

	describe('Construct meta requests', () => {
		it('handles api.itemTypes', () => {
			api().itemTypes().get();
			assert.equal(lrc.method, 'get');
			assert.isNull(lrc.resource.itemTypes);
		});

		it('handles api.itemFields', () => {
			api().itemFields().get();
			assert.equal(lrc.method, 'get');
			assert.isNull(lrc.resource.itemFields);
		});

		it('handles api.schema', () => {
			api().schema().get();
			assert.equal(lrc.method, 'get');
			assert.isNull(lrc.resource.schema);
		});

		it('handles api.itemTypeFields', () => {
			api().itemTypeFields('book').get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.itemType, 'book');
			assert.isNull(lrc.resource.itemTypeFields);
		});

		it('handles api.creatorFields', () => {
			api().creatorFields().get();
			assert.equal(lrc.method, 'get');
			assert.isNull(lrc.resource.creatorFields);
		});

		it('handles api.itemTypeCreatorTypes', () => {
			api().itemTypeCreatorTypes('book').get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.itemType, 'book');
			assert.isNull(lrc.resource.itemTypeCreatorTypes);
		});

		it('handles api.template', () => {
			api().template('book').get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.itemType, 'book');
			assert.isNull(lrc.resource.template);
		});

		it('handles api.template for annotations', () => {
			api().template('annotation', 'underline').get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.itemType, 'annotation');
			assert.equal(lrc.annotationType, 'underline');
			assert.isNull(lrc.resource.template);
		});

		it('handles api.template for attachments', () => {
			api().template('attachment', 'imported_file').get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.itemType, 'attachment');
			assert.equal(lrc.linkMode, 'imported_file');
			assert.isNull(lrc.resource.template);
		});
	});

	describe('Handles pretend calls', () => {
		it('handles api.library.items(I).pretend()', () => {
			api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).pretend();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.items, ITEM_KEY);
			assert.strictEqual(lrc.pretend, true);
		});

		it('handles api.library.items().pretend(post, [I1b, I2b])', () => {
			const body = [{key: 'ITEM1111'}, {key: 'ITEM2222'}];
			api(KEY).library(LIBRARY_KEY).items().pretend('post', body, {format: 'atom'});
			assert.equal(lrc.method, 'post');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
			assert.deepEqual(lrc.body, body);
			assert.strictEqual(lrc.pretend, true);
			assert.strictEqual(lrc.format, 'atom');
		});

		it('handles api.library.items().pretend(delete, [I1, I2])', () => {
			const keysToDelete = ['ITEM1111', 'ITEM2222'];
			api(KEY).library(LIBRARY_KEY).items().pretend('delete', keysToDelete);
			assert.equal(lrc.method, 'delete');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.isNull(lrc.resource.items);
			assert.deepEqual(lrc.itemKey.sort(), keysToDelete.sort());
			assert.strictEqual(lrc.pretend, true);
		});

		it('should normalize apiScheme passed as opts to a pretended post', () => {
			api(KEY).library(LIBRARY_KEY).items().pretend('post', [{key: 'I1'}], {apiScheme: 'app://'});
			assert.equal(lrc.apiScheme, 'app');
		});
	});

	describe('Handles access calls', () => {
		it('handles api.verifyKeyAccess.get()', () => {
			api(KEY).verifyKeyAccess().get();
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.method, 'get');
			assert.isNull(lrc.resource.verifyKeyAccess);
		});

		it('handles api.local().authorize(appName).post()', () => {
			api().local().authorize('Test App').post();
			assert.equal(lrc.method, 'post');
			assert.isNull(lrc.resource.local);
			assert.isNull(lrc.resource.authorize);
			assert.equal(lrc.appName, 'Test App');
			assert.isUndefined(lrc.body);
		});

		it('defaults to the local API address when local() is used', () => {
			api(KEY).local().library(LIBRARY_KEY).items().get();
			assert.isNull(lrc.resource.local);
			assert.equal(lrc.apiScheme, 'http');
			assert.equal(lrc.apiAuthorityPart, 'localhost:23119');
			assert.equal(lrc.apiPath, 'api/');
			api(KEY).library(LIBRARY_KEY).items().get();
			assert.notProperty(lrc, 'apiScheme');
			assert.notProperty(lrc, 'apiAuthorityPart');
			assert.notProperty(lrc, 'apiPath');
		});

		it('keeps an explicitly configured address regardless of local() position', () => {
			api(KEY, { apiAuthorityPart: 'localhost:23120' }).local().library(LIBRARY_KEY).items().get();
			assert.equal(lrc.apiScheme, 'http');
			assert.equal(lrc.apiAuthorityPart, 'localhost:23120');
			assert.equal(lrc.apiPath, 'api/');
			api(KEY).local().library(LIBRARY_KEY).items().get({ apiScheme: 'https', apiPath: '/zotero' });
			assert.equal(lrc.apiScheme, 'https');
			assert.equal(lrc.apiAuthorityPart, 'localhost:23119');
			assert.equal(lrc.apiPath, 'zotero/');
		});

		it('builds local API urls without a local segment', async () => {
			const response = await _api().local().library('user', 0).searches(SEARCH_KEY).items().pretend('get');
			assert.include(response.getData().url, `http://localhost:23119/api/users/0/searches/${SEARCH_KEY}/items?`);
			const authorizeResponse = await _api().local().authorize('Test App').pretend('post');
			assert.include(authorizeResponse.getData().url, 'http://localhost:23119/api/local/authorize?');
		});
	});

	describe('Handles invalid calls', () => {
		it('throws when invalid library is specified', () => {
			let configuredApi = api();
			assert.throws(configuredApi.library.bind(configuredApi, 'foobar', 1), 'Unrecognized library type "foobar"');
		});

		it('throws when delete is called incorrectly', () => {
			let configuredApi = api();
			assert.throws(configuredApi.delete.bind(configuredApi), 'Called delete() without first specifying what to delete');
			assert.throws(configuredApi.delete.bind(configuredApi, 'foobar'), 'Called delete() with string, expected an Array');
		});

		it('throws when registerAttachment is called incorrectly', () => {
			let configuredApi = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY);
			assert.throws(
				configuredApi.registerAttachment.bind(configuredApi, FILE_NAME),
				'Called registerAttachment() without specifying required parameters'
			);
		});

		it('throws when registerAttachment is called with only zipMD5', () => {
			let configuredApi = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY);
			assert.throws(
				() => configuredApi.registerAttachment(FILE_NAME, 11, 22, MD5, ZIP_MD5),
				'both must be provided together'
			);
		});

		it('throws when registerAttachment is called with only zipFilename', () => {
			let configuredApi = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY);
			assert.throws(
				() => configuredApi.registerAttachment(FILE_NAME, 11, 22, MD5, undefined, ZIP_FILENAME),
				'both must be provided together'
			);
		});

		it('throws when attachment is called with zipFilename but without md5sum', () => {
			let configuredApi = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY);
			assert.throws(
				() => configuredApi.attachment(FILE_NAME, FILE, null, undefined, undefined, undefined, ZIP_FILENAME),
				/zipFilename but without md5sum/
			);
		});

		it('throws when attachment is called with both zipFilename and patch/algorithm', () => {
			let configuredApi = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY);
			assert.throws(
				() => configuredApi.attachment(FILE_NAME, FILE, null, MD5, PATCH, 'xdelta', ZIP_FILENAME),
				/both zipFilename and patch\/algorithm/
			);
		});

		it('throws when api.library.settings(KEY).delete', () => {
			let configuredApi = api(KEY).library(LIBRARY_KEY).settings(SETTING_KEY);
			assert.throws(configuredApi.delete.bind(configuredApi, []), 'Arguments to delete() not supported when deleting settings');
		});

		it('throws when api.itemTypeFields() is called without an itemType', () => {
			let configuredApi = api();
			assert.throws(configuredApi.itemTypeFields.bind(configuredApi), 'itemTypeFields() requires an itemType argument');
		});

		it('throws when api.itemTypeCreatorTypes() is called without an itemType', () => {
			let configuredApi = api();
			assert.throws(configuredApi.itemTypeCreatorTypes.bind(configuredApi), 'itemTypeCreatorTypes() requires an itemType argument');
		});

		it('throws when api.template() is called without an itemType', () => {
			let configuredApi = api();
			assert.throws(configuredApi.template.bind(configuredApi), 'template() requires an itemType argument');
		});

		it('throws when api.version() is called with invalid argument', () => {
			let configuredApi = api();
			assert.throws(configuredApi.version.bind(configuredApi), 'version() requires a number argument');
		});

		it('throws when api.apiVersion() is called with invalid argument', () => {
			let configuredApi = api();
			assert.throws(configuredApi.apiVersion.bind(configuredApi), 'apiVersion() requires a number argument');
		});

		it('throws when api.serverID() is called with invalid argument', () => {
			let configuredApi = api();
			assert.throws(configuredApi.serverID.bind(configuredApi), 'serverID() requires a non-empty string argument');
			assert.throws(configuredApi.serverID.bind(configuredApi, ''), 'serverID() requires a non-empty string argument');
		});

		it('throws when api.authorize() is called without an appName', () => {
			let configuredApi = api().local();
			assert.throws(configuredApi.authorize.bind(configuredApi), 'authorize() requires an appName argument');
			assert.throws(configuredApi.authorize.bind(configuredApi, '  '), 'authorize() requires an appName argument');
		});

	});

	describe('Rejects invalid resource/method combinations', () => {
		it('throws when subcollections() is used without a collection key', () => {
			const configuredApi = api(KEY).library(LIBRARY_KEY).subcollections();
			assert.throws(configuredApi.get.bind(configuredApi), 'not a recognized endpoint');
		});

		it('throws on collections(C).children() (silently mis-routes server-side)', () => {
			const configuredApi = api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).children();
			assert.throws(configuredApi.get.bind(configuredApi), 'not a recognized endpoint');
		});

		it('throws on items(I).top() (subset applied to a single item)', () => {
			const configuredApi = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).top();
			assert.throws(configuredApi.get.bind(configuredApi), 'not a recognized endpoint');
		});

		it('throws when a library-independent resource is scoped to a library', () => {
			const configuredApi = api(KEY).library(LIBRARY_KEY).itemTypes();
			assert.throws(configuredApi.get.bind(configuredApi), 'not a recognized endpoint');
		});

		it('throws when a method is not allowed on an otherwise valid endpoint', () => {
			const configuredApi = api(KEY).library(LIBRARY_KEY).collections();
			assert.throws(configuredApi.put.bind(configuredApi, {}), 'PUT is not supported');
		});

		it('throws on saved search items without local()', () => {
			const configuredApi = api(KEY).library(LIBRARY_KEY).searches(SEARCH_KEY).items();
			assert.throws(configuredApi.get.bind(configuredApi), 'only exists in the local API');
		});

		it('throws on saved search items combinations the local API does not serve', () => {
			const searchItems = api(KEY).library(LIBRARY_KEY).local().searches(SEARCH_KEY).items();
			assert.throws(searchItems.post.bind(searchItems, []), 'POST is not supported');
			const noSearchKey = api(KEY).library(LIBRARY_KEY).local().searches().items();
			assert.throws(noSearchKey.get.bind(noSearchKey), 'not a recognized endpoint');
			const topItems = api(KEY).library(LIBRARY_KEY).local().searches(SEARCH_KEY).items().top();
			assert.throws(topItems.get.bind(topItems), 'not a recognized endpoint');
			const itemTags = api(KEY).library(LIBRARY_KEY).local().searches(SEARCH_KEY).items().tags();
			assert.throws(itemTags.get.bind(itemTags), 'not a recognized endpoint');
		});

		it('allows local() on endpoints shared with the web API', () => {
			const configuredApi = api(KEY).library(LIBRARY_KEY).local().items();
			assert.doesNotThrow(configuredApi.get.bind(configuredApi));
		});

		it('throws on local().authorize() with methods other than POST', () => {
			const configuredApi = api().local().authorize('Test App');
			assert.throws(configuredApi.get.bind(configuredApi), 'GET is not supported');
			assert.throws(configuredApi.put.bind(configuredApi, {}), 'PUT is not supported');
		});

		it('throws when local() is used without authorize() and vice versa', () => {
			// local() alone targets the API root, which is GET only
			const localOnly = api().local();
			assert.throws(localOnly.post.bind(localOnly, {}), 'POST is not supported');
			const authorizeOnly = api().authorize('Test App');
			assert.throws(authorizeOnly.post.bind(authorizeOnly), 'only exists in the local API');
		});

		it('throws when local().authorize() is scoped to a library', () => {
			const configuredApi = api().library(LIBRARY_KEY).local().authorize('Test App');
			assert.throws(configuredApi.post.bind(configuredApi), 'not a recognized endpoint');
		});

		it('throws on invalid full-text content combinations', () => {
			const itemLevel = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).fulltext();
			assert.throws(itemLevel.post.bind(itemLevel, []), 'POST is not supported');
			const libraryLevel = api(KEY).library(LIBRARY_KEY).fulltext();
			assert.throws(libraryLevel.put.bind(libraryLevel, {}), 'PUT is not supported');
			const noLibrary = api(KEY).fulltext();
			assert.throws(noLibrary.get.bind(noLibrary), 'not a recognized endpoint');
		});

		it('throws on library-scoped full-text content requests without format: versions', () => {
			// 'format' defaults to 'json', which the API rejects on this endpoint
			const libraryLevel = api(KEY).library(LIBRARY_KEY).fulltext();
			assert.throws(libraryLevel.get.bind(libraryLevel, { since: 42 }), 'only supports format "versions"');
			assert.throws(libraryLevel.post.bind(libraryLevel, []), 'only supports format "versions"');
			assert.throws(
				libraryLevel.get.bind(libraryLevel, { since: 42, format: 'atom' }),
				'only supports format "versions"'
			);
			// an explicit null omits the parameter, leaving the server to default it to 'versions'
			assert.doesNotThrow(libraryLevel.get.bind(libraryLevel, { since: 42, format: null }));
			// the item-scoped endpoint ignores 'format', so the default is fine there
			const itemLevel = api(KEY).library(LIBRARY_KEY).items(ITEM_KEY).fulltext();
			assert.doesNotThrow(itemLevel.get.bind(itemLevel));
		});

		it('allows a bare api().get() request against the API root', () => {
			api().get();
			assert.equal(lrc.method, 'get');
			assert.isUndefined(lrc.resource);
		});

		it('throws on non-GET requests against the API root', () => {
			const configuredApi = api();
			assert.throws(configuredApi.post.bind(configuredApi, {}), 'POST is not supported');
		});

		it('bypasses validation when skipValidation is set', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).children().get({ skipValidation: true });
			assert.equal(lrc.method, 'get');
			assert.equal(lrc.resource.library, LIBRARY_KEY);
			assert.equal(lrc.resource.collections, COLLECTION_KEY);
			assert.isNull(lrc.resource.children);
		});

		it('consumes skipValidation so it never reaches request()', () => {
			api(KEY).library(LIBRARY_KEY).collections(COLLECTION_KEY).children().get({ skipValidation: true });
			assert.notProperty(lrc, 'skipValidation');
		});
	});

	describe('Handles extensions', () => {
		it('allows additional executors', async () => {
			const extension = args => {
				const {config, ef} = args;
				const executor = () => ({response: 'good'});
				return ef.bind(config)({
					executors: [executor, ...config.executors]
				});
			}

			const response = /** @type {unknown} */ (await api().use(extension).library(LIBRARY_KEY).items('AABBCCDD').get());

			assert.equal(response, 'good');
		});

		it('allows configuration via multiple api() calls while preserving additional executors', async () => {
			const extension = args => {
				const {config, ef} = args;
				const executor = () => ({response: 'good'});
				return ef.bind(config)({
					executors: [executor, ...config.executors]
				});
			}

			const response = /** @type {unknown} */ (await api().use(extension).api().library(LIBRARY_KEY).api().items('AABBCCDD').api().get());
			assert.equal(response, 'good');
		});

		it('allows additional functions', async () => {
			const extension = args => {
				const {config, ef, functions} = args;
				functions.foo = function () {
					return ef.bind(this)({
						isFoo: true
					})
				};

				return ef.bind(config)();
			}

			const partial = api().use(extension);
			const configWithoutFoo = await partial.library(LIBRARY_KEY).items('AABBCCDD').getConfig();
			assert.notProperty(configWithoutFoo, 'isFoo');

			const configWithFoo = await partial.foo().library(LIBRARY_KEY).items('AABBCCDD').getConfig();
			assert.property(configWithFoo, 'isFoo');
			assert.equal(configWithFoo.isFoo, true);
		});

		it('allows configuration via multiple api() calls while preserving extension functions', async () => {
			const extension = args => {
				const {config, ef, functions} = args;
				functions.foo = function () {
					return ef.bind(this)({
						isFoo: true
					})
				};

				return ef.bind(config)();
			}

			const partial = api().use(extension).api(KEY);
			const configWithoutFoo = await partial.library(LIBRARY_KEY).items('AABBCCDD').getConfig();
			assert.notProperty(configWithoutFoo, 'isFoo');

			const configWithFoo = await partial.foo().library(LIBRARY_KEY).items('AABBCCDD').getConfig();
			assert.property(configWithFoo, 'isFoo');
			assert.equal(configWithFoo.isFoo, true);
			assert.equal(configWithFoo.zoteroApiKey, KEY);
		});

		it('installs default executor', () => {
			const regularApi = _api();
			assert.equal(regularApi.getConfig().executors[0], _request);
		});
	});
});
