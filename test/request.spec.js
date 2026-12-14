import { describe, it, beforeEach, afterEach } from 'node:test';
import { getEventListeners } from 'node:events';
import fetchMock from 'fetch-mock';
import {assert} from 'chai';
import _request from '../src/request.js';
import {validateRequest} from '../src/validate.js';
import {
	ApiResponse, AuthorizeResponse, DeleteResponse, ErrorResponse, FileDownloadResponse,
	FileUploadResponse, FileUrlResponse, FullTextStatusResponse, MultiReadResponse,
	MultiWriteResponse, PretendResponse, RawApiResponse, SchemaResponse, SingleReadResponse,
	SingleWriteResponse,
} from '../src/response.js';

import singleGetResponseFixture from './fixtures/single-object-get-response.js';
import multiGetResponseFixture from './fixtures/multi-object-get-response.js';
import tagsResponseFixture from './fixtures/tags-data-response.js';
import searchesResponseFixture from './fixtures/searches-data-response.js';
import itemTypesDataFixture from './fixtures/item-types-data.js';
import multiMixedWriteResponseFixture from './fixtures/multi-mixed-write-response.js';
import multiSuccessWriteResponseFixture from './fixtures/multi-success-write-response.js';
import settingsResponseFixture from './fixtures/settings-response.js';
import keysCurrentResponse from './fixtures/keys-current-response.js';
import userGroupsFixture from './fixtures/user-groups-response.js';

const FILE = Uint8ClampedArray.from('lorem ipsum'.split('').map(e => e.charCodeAt(0))).buffer;
const FILE_MD5 = '80a751fde577028640c419000e33eba6';
const FILE_NAME = 'test.txt';
const NEW_FILE = Uint8ClampedArray.from('lorem dolot ipsum'.split('').map(e => e.charCodeAt(0))).buffer;
const NEW_FILE_MD5 = '0293973cad1be8dbda55d94c53069865';
const FILE_PATCH = new Uint8Array(28);
const INNER_FILE_MD5 = 'aaaabbbbccccddddeeeeffff00001111';
const API_KEY = 'test';

const request = async (opts) => {
	const config = await _request(opts);
	return 'response' in config && config.response || undefined;
}

const requestError = opts => request(opts).then(
	() => {
		throw new Error('Expected the request to fail');
	},
	error => error
);

const withRetryAfter = (status, retryAfter) => ({
	status,
	headers: {'Retry-After': retryAfter},
	body: 'Too many requests',
});

describe('ZoteroJS request', () => {
	beforeEach(() => {
		fetchMock.mockGlobal().catch(({url}) => {
			throw (new Error(`A request to ${url} was not expected`));
		});
	});

	afterEach(() => fetchMock.hardReset());

	describe('Meta read requests', () => {
		it('should get item types', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/itemTypes',
				itemTypesDataFixture
			);

			return request({
				resource: {
					itemTypes: null
				}
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.strictEqual(response.getResponseType(), 'ApiResponse');
				assert.strictEqual(response.getData().length, 2);
				assert.isNull(response.getLinks());
				assert.isNull(response.getMeta());
			});
		});

		it('should get schema', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/schema',
				{version: 26, itemTypes: [], meta: {}, csl: {}, locales: {},}
			);

			return request({
				resource: {
					schema: null
				}
			}).then(response => {
				assert.instanceOf(response, SchemaResponse);
				assert.strictEqual(response.getResponseType(), 'SchemaResponse');
				assert.strictEqual(response.getData().version, 26);
				assert.strictEqual(response.getVersion(), 26);
				assert.isNull(response.getLinks());
				assert.isNull(response.getMeta());
			});
		})

		it('should get item template', () => {
			fetchMock.route(
				/https:\/\/api.zotero.org\/items\/new\/?.*?itemType=book/i,
				{
					itemType: 'book',
					title: ''
				}
			);

			return request({
				resource: {
					template: null
				},
				itemType: 'book'
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.strictEqual(response.getData().itemType, 'book');
				assert.strictEqual(Object.keys(response.getData()).length, 2);
			});
		});

		it('should get annotation template', () => {
			fetchMock.route(
				({url}) => {
					return url.startsWith('https://api.zotero.org/items/new') &&
						[
							['itemType', 'annotation'],
							['annotationType', 'highlight']
						].every(([q, v]) => url.match(new RegExp(`\\b${q}=${v}\\b`)));
				}, {
					itemType: 'annotation',
					annotationType: 'highlight'
				}
			);

			return request({
				resource: {
					template: null
				},
				itemType: 'annotation',
				annotationType: 'highlight'
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.strictEqual(response.getData().itemType, 'annotation');
				assert.strictEqual(Object.keys(response.getData()).length, 2);
			});
		});
	});

	describe('Item read requests', () => {
		it('should get a single item', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/X42A7DEE',
				{
					headers: {'Last-Modified-Version': 1},
					body: singleGetResponseFixture
				}
			);

			return request({
				resource: {
					library: 'u475425',
					items: 'X42A7DEE'
				}
			}).then(response => {
				assert.instanceOf(response, SingleReadResponse);
				assert.strictEqual(response.getResponseType(), 'SingleReadResponse');
				assert.strictEqual(response.getLinks().self.href, 'https://api.zotero.org/users/475425/items/X42A7DEE');
				assert.strictEqual(response.getMeta().parsedDate, '1993');
				assert.strictEqual(response.getVersion(), 1);
				assert.strictEqual(Object.keys(response.getLinks()).length, 2);
				assert.strictEqual(response.getData().key, 'X42A7DEE');
				assert.isNull(response.getServerID());
			});
		});

		it('should expose a Zotero-Server-ID response header', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/X42A7DEE',
				{
					headers: {'Last-Modified-Version': 1, 'Zotero-Server-ID': '4X1XABCD'},
					body: singleGetResponseFixture
				}
			);

			return request({
				resource: {
					library: 'u475425',
					items: 'X42A7DEE'
				}
			}).then(response => {
				assert.strictEqual(response.getServerID(), '4X1XABCD');
			});
		});

		it('should get /top items from a user library', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/top'));
				assert.strictEqual(opts.method, 'get');
				return true;
			}, {
				headers: {
					'Last-Modified-Version': 1337,
					'Total-Results': 15,
					'Link': '<https://api.zotero.org/users/475425/items/top?start=15>; rel="next", <https://api.zotero.org/users/475425/items/top?start=150>; rel="last", <https://www.zotero.org/users/475425/items/top>; rel="alternate"'
				},
				body: multiGetResponseFixture
			});

			return request({
				resource: {
					library: 'u475425',
					items: null,
					top: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 15);
				assert.strictEqual(response.getLinks().length, 15);
				assert.strictEqual(response.getVersion(), 1337);
				assert.strictEqual(response.getMeta().length, 15);
				assert.deepEqual(response.getRelLinks(), {
					next: 'https://api.zotero.org/users/475425/items/top?start=15',
					last: 'https://api.zotero.org/users/475425/items/top?start=150',
					alternate: 'https://www.zotero.org/users/475425/items/top'
				});
			});
		});

		it('should get /top items from a group library', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/groups/123456/items/top',
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'g123456',
					items: null,
					top: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 15);
			});
		});

		it('should get items from the trash', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/trash',
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					items: null,
					trash: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 15);
			});
		});

		it('should get subcollections from the collection', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/collections/N7W92H48/collections',
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					collections: 'N7W92H48',
					subcollections: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 15);
			});
		});

		it('should get items from the collection', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/collections/N7W92H48/items',
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					collections: 'N7W92H48',
					items: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 15);
			});
		});

		it('should get /top items from the collection', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/collections/N7W92H48/items/top',
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					collections: 'N7W92H48',
					items: null,
					top: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 15);
			});
		});

		it('should get items from My Publications', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/publications/items',
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					publications: null,
					items: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 15);
			});
		});

		it('should get a single tag by name', () => {
			fetchMock.route(
				/https:\/\/api\.zotero\.org\/users\/475425\/tags\?.*?tag=Fiction.*?/,
				tagsResponseFixture.slice(-1)
			);

			return request({
				resource: {
					library: 'u475425',
					tags: null
				},
				tag: 'Fiction'
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.strictEqual(response.getData().length, 1);
			});
		});

		it('should get a single search', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/searches',
				searchesResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					searches: null
				},
				searchKey: 'HHF7BB4C'
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.strictEqual(response.getData().length, 1);
			});
		});

		it('should handle sorting and pagination', () => {
			fetchMock.route(
				({url}) => {
					let parsedUrl = new URL(url);
					parsedUrl = parsedUrl.search.slice(1);
					parsedUrl = parsedUrl.split('&');
					if (!parsedUrl.includes('sort=title')) {
						return false;
					}
					if (!parsedUrl.includes('direction=asc')) {
						return false;
					}
					if (!parsedUrl.includes('limit=50')) {
						return false;
					}
					if (!parsedUrl.includes('start=25')) {
						return false;
					}
					return true;
				},
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				sort: 'title',
				direction: 'asc',
				limit: 50,
				start: 25
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 15);
			});
		});

		it('should handle searching by itemKey', () => {
			fetchMock.route(
				({url}) => {
					let parsedUrl = new URL(url);
					parsedUrl = parsedUrl.search.slice(1);
					parsedUrl = parsedUrl.split('&');
					return parsedUrl.includes('itemKey=N7W92H48');

				},
				[multiGetResponseFixture[0]]
			);

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				itemKey: 'N7W92H48'
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 1);
			});
		});

		it('should handle multiple response with missing headers', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/top'));
				assert.strictEqual(opts.method, 'get');
				return true;
			}, {
				headers: {},
				body: multiGetResponseFixture
			});

			return request({
				resource: {
					library: 'u475425',
					items: null,
					top: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.deepEqual(response.getRelLinks(), {});
				assert.isNull(response.getTotalResults());
				assert.isNull(response.getVersion());
			});
		});
	});

	describe('Misc read requests', () => {
		it('should get a single search', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/searches',
				searchesResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					searches: null
				},
				searchKey: 'HHF7BB4C'
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getData().length, 1);
			});
		});

		it('should get searches', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/searches',
				searchesResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					searches: null
				}
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.strictEqual(response.getData().length, 1);
			});
		});

		it('should get a set of all tags in the library', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/tags',
				tagsResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					tags: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 25);
			});
		});

		it('should get a set of tags for top items in the library', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/top/tags',
				tagsResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					items: null,
					top: null,
					tags: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 25);
			});
		});

		it('should get a set of tags for top items in a collection', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/collections/N7W92H48/items/top/tags',
				tagsResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					collections: 'N7W92H48',
					items: null,
					top: null,
					tags: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 25);
			});
		});

		it('should get a set of manual tags for top items in a collection', () => {
			fetchMock.route(
				({url}) => {
					assert.isOk(
						url.startsWith('https://api.zotero.org/users/475425/collections/N7W92H48/items/top/tags')
					);
					assert.include(url, 'tagType=0');
					return true;
				}, tagsResponseFixture
			);

			return request({
				tagType: 0,
				resource: {
					library: 'u475425',
					collections: 'N7W92H48',
					items: null,
					top: null,
					tags: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 25);
			});
		});

		it('should get a set of tags for trashed items', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/trash/tags',
				tagsResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					items: null,
					trash: null,
					tags: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 25);
			});
		});

		it('should get a set of tags for items in "My Publications"', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/publications/items/tags',
				tagsResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					items: null,
					publications: null,
					tags: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 25);
			});
		});

		it('should get a set of tags for filtered by itemsQ and itemsTag', () => {
			fetchMock.route(
				({url}) => {
					assert.isOk(
						url.startsWith('https://api.zotero.org/users/475425/items/tags')
					);
					assert.include(url, "itemQ=foo");
					assert.include(url, "itemQMode=everything");
					assert.include(url, "itemTag=bar");
					assert.include(url, "itemTag=baz");
					return true;
				}, tagsResponseFixture
			);

			return request({
				itemQ: 'foo',
				itemQMode: 'everything',
				itemTag: ['bar', 'baz'],
				resource: {
					library: 'u475425',
					items: null,
					tags: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData().length, 25);
			});
		});

		it('should get settings', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/settings',
				settingsResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					settings: null,
				}
			}).then(response => {
				assert.instanceOf(response, SingleReadResponse);
				assert.strictEqual(response.getResponseType(), 'SingleReadResponse');
				assert.lengthOf(response.getData().tagColors.value, 2);
			});
		});

		it('should get individual keys from settings', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/settings/tagColors',
				settingsResponseFixture.tagColors
			);

			return request({
				resource: {
					library: 'u475425',
					settings: 'tagColors',
				}
			}).then(response => {
				assert.instanceOf(response, SingleReadResponse);
				assert.strictEqual(response.getResponseType(), 'SingleReadResponse');
				assert.lengthOf(response.getData().value, 2);
			});
		});

		it('should get user-accessible groups', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/groups',
				userGroupsFixture
			);

			return request({
				resource: {
					library: 'u475425',
					groups: null,
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.getData()[0].id, 51240);
			});
		});

		it('should get deleted content', () => {
			const responseRaw = {
				'collections': [],
				'items': ['AABBCCDD'],
				'searches': [],
				'tags': [],
				'settings': []
			};

			fetchMock.once(
				/https:\/\/api.zotero.org\/users\/475425\/?.*?since=42/i,
				responseRaw
			);

			return request({
				resource: {
					library: 'u475425',
					deleted: null,
				},
				since: 42
			}).then(response => {
				assert.instanceOf(response, SingleReadResponse);
				assert.strictEqual(response.getResponseType(), 'SingleReadResponse');
				assert.deepEqual(response.getData(), responseRaw);
			});
		});

		it('should only return url and config if pretend = true', () => {
			return request({
				resource: {
					library: 'u475425',
					collections: 'N7W92H48',
					items: null,
					top: null,
				},
				start: 100,
				limit: 50,
				ifUnmodifiedSinceVersion: 42,
				pretend: true
			}).then(response => {
				assert.instanceOf(response, PretendResponse);
				assert.strictEqual(response.getResponseType(), 'PretendResponse');
				assert.isNull(response.getVersion());
				const {url, fetchConfig} = response.getData();
				assert.include(url, 'https://api.zotero.org/users/475425/collections/N7W92H48/items/top')
				assert.include(url, 'format=json')
				assert.include(url, 'start=100')
				assert.include(url, 'limit=50')
				assert.strictEqual(fetchConfig.method, 'GET');
				assert.strictEqual(fetchConfig.headers['If-Unmodified-Since-Version'], 42);
			});
		});

		it('should place the saved search before items in the url', () => {
			return request({
				resource: {
					library: 'u0',
					searches: 'HHF7BB4C',
					items: null,
				},
				apiScheme: 'http',
				apiAuthorityPart: 'localhost:23119',
				apiPath: 'api/',
				pretend: true
			}).then(response => {
				const { url } = response.getData();
				assert.include(url, 'http://localhost:23119/api/users/0/searches/HHF7BB4C/items?');
			});
		});

		it('should send a Zotero-API-Version header when zoteroApiVersion is set', () => {
			return request({
				resource: { library: 'u475425', items: null },
				zoteroApiVersion: 3,
				pretend: true
			}).then(response => {
				const { fetchConfig } = response.getData();
				assert.strictEqual(fetchConfig.headers['Zotero-API-Version'], 3);
			});
		});

		it('should not send a Zotero-API-Version header by default', () => {
			return request({
				resource: { library: 'u475425', items: null },
				pretend: true
			}).then(response => {
				const { fetchConfig } = response.getData();
				assert.notProperty(fetchConfig.headers, 'Zotero-API-Version');
			});
		});

		it('should send a Zotero-Server-ID header when zoteroServerID is set', () => {
			return request({
				resource: { library: 'u475425', items: null },
				zoteroServerID: '4X1XABCD',
				pretend: true
			}).then(response => {
				const { fetchConfig } = response.getData();
				assert.strictEqual(fetchConfig.headers['Zotero-Server-ID'], '4X1XABCD');
				assert.isNull(response.getServerID());
			});
		});

		it('should not send a Zotero-Server-ID header by default', () => {
			return request({
				resource: { library: 'u475425', items: null },
				pretend: true
			}).then(response => {
				const { fetchConfig } = response.getData();
				assert.notProperty(fetchConfig.headers, 'Zotero-Server-ID');
			});
		});

		it('should verify key access', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/keys/current',
				keysCurrentResponse
			);

			return request({
				resource: {verifyKeyAccess: null}
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.strictEqual(response.getResponseType(), 'ApiResponse');
				assert.deepEqual(response.getData(), keysCurrentResponse);
			});
		});
	});

	describe('Get requests with extra params', () => {
		it('should include headers in the request', () => {
			// fetch-mock v12 normalizes header names to lowercase and values to strings
			fetchMock.route(
				({ options: opts}) => {
					assert.property(opts, 'headers');
					assert.strictEqual(opts.headers['authorization'], 'a');
					assert.strictEqual(opts.headers['zotero-write-token'], 'b');
					assert.strictEqual(opts.headers['if-modified-since-version'], '1');
					assert.strictEqual(opts.headers['if-unmodified-since-version'], '1');
					assert.strictEqual(opts.headers['content-type'], 'c');
					assert.strictEqual(opts.headers['zotero-schema-version'], '29');
					assert.strictEqual(opts.headers['zotero-allowed-request'], '1');
					return true;
				}, {}
			);

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				'authorization': 'a',
				'zoteroWriteToken': 'b',
				'ifModifiedSinceVersion': 1,
				'ifUnmodifiedSinceVersion': 1,
				'contentType': 'c',
				'zoteroSchemaVersion': 29,
				'zoteroAllowedRequest': '1'
			});
		});

		it('should not include unnecessary headers', () => {
			fetchMock.route(
				({options: opts}) => {
					assert.property(opts, 'headers');
					assert.notProperty(opts.headers, 'authorization');
					assert.notProperty(opts.headers, 'zotero-write-token');
					assert.notProperty(opts.headers, 'if-modified-since-version');
					assert.notProperty(opts.headers, 'if-unmodified-since-version');
					assert.notProperty(opts.headers, 'content-type');
					assert.notProperty(opts.headers, 'zotero-schema-version');
					assert.notProperty(opts.headers, 'zotero-allowed-request');
					return true;
				}, {}
			);

			return request({
				resource: {
					schema: null,
				},
			});
		});

		it('should include query params in the request', () => {
			fetchMock.route(
				({url}) => {
					return [
						'collectionKey', 'content', 'direction', 'format', 'include', 'includeTrashed',
						'itemKey', 'itemType', 'limit', 'q', 'qmode', 'searchKey', 'since', 'sort',
						'start', 'style', 'tag', 'tagType'
					].every(qp => url.includes(`${qp}=${qp}`));
				}, {}
			);

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				collectionKey: 'collectionKey',
				content: 'content',
				direction: 'direction',
				format: 'format',
				include: 'include',
				includeTrashed: 'includeTrashed',
				itemKey: 'itemKey',
				itemType: 'itemType',
				limit: 'limit',
				q: 'q',
				qmode: 'qmode',
				searchKey: 'searchKey',
				since: 'since',
				sort: 'sort',
				start: 'start',
				style: 'style',
				tag: 'tag',
				tagType: 'tagType',
			});
		});

		it('should handle arrays as query params', () => {
			fetchMock.get(
				'https://api.zotero.org/users/475425/items?format=json&tag=aaa&tag=bbb',
				multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				tag: ['aaa', 'bbb'],
			});
		});

		it('should include query params with value 0', () => {
			fetchMock.route(
				({url}) => {
					assert.include(url, 'since=0');
					return true;
				}, multiGetResponseFixture
			);

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				since: 0,
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
			});
		});
	});

	describe('Failing, empty & raw response get requests', () => {
		it('should throw ErrorResponse for non ok results', () => {
			fetchMock.route('begin:https://api.zotero.org/', {
				status: 404,
				body: 'These aren\'t the droids You are looking for'
			});

			return request({
				resource: {
					library: 'u475425',
					items: null
				}
			}).then(() => {
				throw new Error('fail');
			}).catch(async error => {
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.getResponseType(), 'ErrorResponse');
				assert.isNull(error.getVersion());
				assert.isNull(error.getServerID());
				assert.strictEqual(error.message, '404: Not Found');
				assert.strictEqual(error.reason, 'These aren\'t the droids You are looking for');
				assert.strictEqual(error.response.bodyUsed, false);
			});
		});

		it('should expose a Zotero-Server-ID header on an ErrorResponse', () => {
			fetchMock.route('begin:https://api.zotero.org/', {
				status: 412,
				headers: {'Zotero-Server-ID': '4X1XABCD'},
				body: 'Zotero-Server-ID does not match this server'
			});

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				method: 'post',
				body: []
			}).then(() => {
				throw new Error('fail');
			}).catch(error => {
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.getServerID(), '4X1XABCD');
			});
		});

		it('should handly empty-body 304 response', () => {
			fetchMock.route('begin:https://api.zotero.org/', new Response(null, {status: 304}));

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				ifModifiedSinceVersion: 42
			}).then(response => {
				assert.instanceOf(response, SingleReadResponse);
				assert.strictEqual(response.getResponseType(), 'SingleReadResponse');
				assert.isNull(response.getData());
				assert.strictEqual(response.response.status, 304);
			});
		});

		it('should return raw response for non-json requests', () => {
			fetchMock.route('begin:https://api.zotero.org/', {
				status: 200,
				body: '<xml></xml>'
			});

			return request({
				resource: {
					library: 'u475425',
					items: null
				},
				format: 'atom'
			}).then(response => {
				assert.instanceOf(response, RawApiResponse);
				assert.strictEqual(response.getResponseType(), 'RawApiResponse');
				assert.strictEqual(response.raw.status, 200);
				assert.strictEqual(response.raw.bodyUsed, false);
			});
		});

		it('should be possible to make an empty requests', () => {
			fetchMock.route('https://api.zotero.org/', {
				status: 200,
				body: 'Nothing to see here.'
			});

			return request({
				resource: {},
				format: null
			}).then(response => {
				assert.instanceOf(response, RawApiResponse);
				assert.strictEqual(response.raw.status, 200);
				assert.strictEqual(response.raw.url, 'https://api.zotero.org/');
				assert.property(response.raw, 'body');
				assert.strictEqual(response.raw.bodyUsed, false);
			});
		});

		it('should retry request on error if configured to do so', { timeout: 4000 }, async () => {
			fetchMock.route('begin:https://api.zotero.org/users/475425/items/top', {
				status: 500,
				body: 'Nope'
			}, {repeat: 2});
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/top',
				multiGetResponseFixture,
				{repeat: 1}
			);

			return request({
				retry: 2,
				resource: {
					library: 'u475425',
					items: null,
					top: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.options.retryCount, 2);
			});
		}) // timeout 4s: first retry after 1 sec, second after further 2 sec, 1 sec for everything else

		it('should cap the exponential backoff delay at 60 seconds', async t => {
			const realSetTimeout = globalThis.setTimeout;
			const timer = t.mock.method(globalThis, 'setTimeout', callback => realSetTimeout(callback, 0));
			fetchMock.route('begin:https://api.zotero.org/users/475425/items/top', {
				status: 500,
				body: 'Nope'
			}, {repeat: 8});
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/top',
				multiGetResponseFixture,
				{repeat: 1}
			);

			const response = await request({
				retry: 8,
				resource: {
					library: 'u475425',
					items: null,
					top: null
				}
			});
			assert.deepEqual(
				timer.mock.calls.map(call => call.arguments[1]),
				[1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]
			);
			assert.strictEqual(response.options.retryCount, 8);
		});

		it('should not cap an explicit retry delay', async t => {
			const realSetTimeout = globalThis.setTimeout;
			const timer = t.mock.method(globalThis, 'setTimeout', callback => realSetTimeout(callback, 0));
			fetchMock.route('begin:https://api.zotero.org/users/475425/items/top', {
				status: 500,
				body: 'Nope'
			}, {repeat: 1});
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/top',
				multiGetResponseFixture,
				{repeat: 1}
			);

			const response = await request({
				retry: 1,
				retryDelay: 90,
				resource: {
					library: 'u475425',
					items: null,
					top: null
				}
			});
			assert.deepEqual(timer.mock.calls.map(call => call.arguments[1]), [90000]);
			assert.strictEqual(response.options.retryCount, 1);
		});

		it('should retry request on error immediately configured to do so', async () => {
			fetchMock.route('begin:https://api.zotero.org/users/475425/items/top', {
				status: 500,
				body: 'Nope'
			}, {repeat: 5});
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/top',
				multiGetResponseFixture,
				{repeat: 1}
			);

			return request({
				retry: 6,
				retryDelay: 0,
				resource: {
					library: 'u475425',
					items: null,
					top: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.getResponseType(), 'MultiReadResponse');
				assert.strictEqual(response.options.retryCount, 5);
			});
		})
	});

	describe('Rate limiting headers', () => {
		const url = 'begin:https://api.zotero.org/users/475425/items/top';
		const resource = {library: 'u475425', items: null, top: null};

		describe('Retry-After', () => {
			it('should retry a 429 response after the delay in Retry-After', async () => {
				fetchMock.route(url, withRetryAfter(429, '0.2'), {repeat: 1});
				fetchMock.route(url, multiGetResponseFixture, {repeat: 1});
				const start = performance.now();
				const response = await request({retry: 2, resource});
				assert.isAtLeast(performance.now() - start, 190);
				assert.instanceOf(response, MultiReadResponse);
				assert.strictEqual(response.options.retryCount, 1);
				assert.lengthOf(fetchMock.callHistory.calls(), 2);
			});

			it('should use Retry-After instead of exponential backoff for a 503 response', async () => {
				fetchMock.route(url, withRetryAfter(503, '0'), {repeat: 1});
				fetchMock.route(url, multiGetResponseFixture, {repeat: 1});
				const start = performance.now();
				const response = await request({retry: 1, resource});
				assert.isBelow(performance.now() - start, 500);
				assert.strictEqual(response.options.retryCount, 1);
			});

			it('should fail without retrying when Retry-After exceeds maxRetryAfter', async () => {
				fetchMock.route(url, withRetryAfter(503, '300'));
				const start = performance.now();
				const error = await requestError({retry: 2, resource});
				assert.isBelow(performance.now() - start, 500);
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.getRetryAfter(), 300);
				assert.strictEqual(error.options.retryCount, 0);
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			for (const maxRetryAfter of [undefined, null]) {
				it(`should apply the default maxRetryAfter when it is set to ${maxRetryAfter}`, {timeout: 2000}, async () => {
					fetchMock.route(url, withRetryAfter(429, '0.1'), {repeat: 1});
					fetchMock.route(url, withRetryAfter(429, '31'), {repeat: 1});
					const error = await requestError({retry: 2, maxRetryAfter, resource});
					assert.instanceOf(error, ErrorResponse);
					assert.strictEqual(error.options.retryCount, 1);
					assert.strictEqual(error.getRetryAfter(), 31);
					assert.lengthOf(fetchMock.callHistory.calls(), 2);
				});
			}

			it('should retry when Retry-After equals maxRetryAfter', async () => {
				fetchMock.route(url, withRetryAfter(429, '0.1'), {repeat: 1});
				fetchMock.route(url, multiGetResponseFixture, {repeat: 1});
				const response = await request({retry: 1, maxRetryAfter: 0.1, resource});
				assert.strictEqual(response.options.retryCount, 1);
			});

			it('should honour a custom maxRetryAfter', async () => {
				fetchMock.route(url, withRetryAfter(429, '0.1'));
				const error = await requestError({retry: 1, maxRetryAfter: 0.05, resource});
				assert.instanceOf(error, ErrorResponse);
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should count Retry-After retries against the retry limit', async () => {
				fetchMock.route(url, withRetryAfter(429, '0'));
				const error = await requestError({retry: 2, resource});
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.options.retryCount, 2);
				assert.strictEqual(error.getRetryAfter(), 0);
				assert.lengthOf(fetchMock.callHistory.calls(), 3);
			});

			it('should not retry unless retry is configured', async () => {
				fetchMock.route(url, withRetryAfter(429, '0'));
				const error = await requestError({resource});
				assert.instanceOf(error, ErrorResponse);
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should not retry a 429 response without Retry-After', async () => {
				fetchMock.route(url, {status: 429, body: 'Too many authentication failures'});
				const error = await requestError({retry: 2, resource});
				assert.instanceOf(error, ErrorResponse);
				assert.isNull(error.getRetryAfter());
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should accept Retry-After as an HTTP-date', async () => {
				fetchMock.route(url, withRetryAfter(429, new Date(Date.now() - 1000).toUTCString()), {repeat: 1});
				fetchMock.route(url, multiGetResponseFixture, {repeat: 1});
				const response = await request({retry: 1, resource});
				assert.strictEqual(response.options.retryCount, 1);
			});

			it('should not retry a 429 response with an invalid Retry-After', async () => {
				fetchMock.route(url, withRetryAfter(429, 'soon'));
				const error = await requestError({retry: 2, resource});
				assert.instanceOf(error, ErrorResponse);
				assert.isNull(error.getRetryAfter());
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should fall back to the retry delay for a 503 response with an invalid Retry-After', async () => {
				fetchMock.route(url, withRetryAfter(503, 'soon'), {repeat: 1});
				fetchMock.route(url, multiGetResponseFixture, {repeat: 1});
				const response = await request({retry: 1, retryDelay: 0, resource});
				assert.strictEqual(response.options.retryCount, 1);
			});

			it('should stop waiting for Retry-After when the request is aborted', async () => {
				fetchMock.route(url, withRetryAfter(429, '10'));
				const controller = new AbortController();
				setTimeout(() => controller.abort(), 20);
				const start = performance.now();
				const error = await requestError({retry: 1, resource, signal: controller.signal});
				assert.isBelow(performance.now() - start, 1000);
				assert.strictEqual(error.name, 'AbortError');
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should stop waiting for exponential backoff when the request is aborted, rejecting with the abort reason', async () => {
				fetchMock.route(url, {status: 500, body: 'Nope'});
				const controller = new AbortController();
				const reason = new Error('Navigated away');
				setTimeout(() => controller.abort(reason), 20);
				const start = performance.now();
				const error = await requestError({retry: 1, resource, signal: controller.signal});
				assert.isBelow(performance.now() - start, 500);
				assert.strictEqual(error, reason);
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should not wait for Retry-After when the request is aborted before the wait starts', async () => {
				fetchMock.route(url, withRetryAfter(429, '10'));
				const controller = new AbortController();
				const mockedFetch = globalThis.fetch;
				globalThis.fetch = async (...args) => {
					const response = await mockedFetch(...args);
					controller.abort();
					return response;
				};
				const start = performance.now();
				const error = await requestError({retry: 1, resource, signal: controller.signal});
				assert.isBelow(performance.now() - start, 1000);
				assert.strictEqual(error, controller.signal.reason);
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should reject with an AbortError when aborted through a signal without a reason, as in browsers lacking AbortSignal.reason', async () => {
				fetchMock.route(url, withRetryAfter(429, '10'));
				const controller = new AbortController();
				Object.defineProperty(controller.signal, 'reason', {value: undefined});
				setTimeout(() => controller.abort(), 20);
				const error = await requestError({retry: 1, resource, signal: controller.signal});
				assert.instanceOf(error, DOMException);
				assert.strictEqual(error.name, 'AbortError');
			});

			it('should not leave an abort listener on the signal once the Retry-After delay has elapsed', async () => {
				fetchMock.route(url, withRetryAfter(429, '0'), {repeat: 1});
				fetchMock.route(url, multiGetResponseFixture, {repeat: 1});
				const {signal} = new AbortController();
				const response = await request({retry: 1, resource, signal});
				assert.strictEqual(response.options.retryCount, 1);
				assert.lengthOf(getEventListeners(signal, 'abort'), 0);
			});
		});

		describe('Backoff', () => {
			it('should expose a Backoff header on a successful response', async () => {
				fetchMock.route(url, {status: 200, headers: {'Backoff': '120'}, body: multiGetResponseFixture});
				const response = await request({resource});
				assert.strictEqual(response.getBackoff(), 120);
				assert.lengthOf(fetchMock.callHistory.calls(), 1);
			});

			it('should expose a Backoff header on an ErrorResponse', async () => {
				fetchMock.route(url, {status: 503, headers: {'Backoff': '120'}, body: 'Service unavailable'});
				const error = await requestError({resource});
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.getBackoff(), 120);
			});

			it('should return null when there is no Backoff header', async () => {
				fetchMock.route(url, multiGetResponseFixture);
				const response = await request({resource});
				assert.isNull(response.getBackoff());
			});
		});
	});

	describe('Item write & delete requests', () => {
		it('should post a single item', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items'));
				assert.strictEqual(opts.method, 'post');
				assert.propertyVal(opts.headers, 'content-type', 'application/json');
				return true;
			}, {
				headers: {
					'Last-Modified-Version': 1337
				},
				body: multiSuccessWriteResponseFixture
			});

			const item = {
				'key': 'AZBCAADA',
				'version': 0,
				'itemType': 'book',
				'title': 'My Amazing Book'
			};

			return request({
				method: 'post',
				body: [item],
				resource: {
					library: 'u475425',
					items: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiWriteResponse);
				assert.strictEqual(response.getResponseType(), 'MultiWriteResponse');
				assert.isOk(response.isSuccess());
				assert.strictEqual(response.getVersion(), 1337);
				assert.strictEqual(response.getData()[0].key, 'AZBCAADA');
				assert.strictEqual(response.getData()[0].title, 'My Amazing Book');
				assert.strictEqual(response.getData()[0].itemType, 'book');
				assert.strictEqual(response.getData()[0].version, 1337);
				assert.deepEqual(response.getLinks()[0], null);
				assert.deepEqual(response.getMeta()[0], null);
			});
		});

		it('should use new data from successful write response', () => {
			const item = {
				'version': 0,
				'itemType': 'book',
				'title': 'My Amazing Book'
			};

			fetchMock.post(({url}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items'));
				return true;
			}, {
				headers: {
					'Last-Modified-Version': 1337
				},
				body: {
					...multiSuccessWriteResponseFixture,
					successful: {
						"0": {
							data: {
								...item,
								version: 1337,
								key: 'AZBCAADA',
								dateAdded: "2018-07-05T09:24:36Z",
								dateModified: "2018-07-05T09:24:36Z",
								tags: [],
								relations: {}
							},
							meta: {
								parsedDate: "1987"
							},
							links: {
								self: {
									href: 'https://api.zotero.org/users/475425/items/AZBCAADA'
								}
							},
						}
					}
				}
			});

			return request({
				method: 'post',
				body: [item],
				resource: {
					library: 'u475425',
					items: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiWriteResponse);
				assert.strictEqual(response.getResponseType(), 'MultiWriteResponse');
				assert.isOk(response.isSuccess());
				assert.strictEqual(response.getData()[0].key, 'AZBCAADA');
				assert.strictEqual(response.getData()[0].title, 'My Amazing Book');
				assert.strictEqual(response.getData()[0].dateAdded, '2018-07-05T09:24:36Z');
				assert.strictEqual(response.getData()[0].dateModified, '2018-07-05T09:24:36Z');
				assert.strictEqual(response.getData()[0].version, 1337);
				assert.notProperty(response.getData()[0], 'meta');
				assert.strictEqual(response.getMeta()[0].parsedDate, "1987");
				assert.strictEqual(response.getLinks()[0].self.href, "https://api.zotero.org/users/475425/items/AZBCAADA");
			});
		});

		it('should accept response with new data but no meta or links', async () => {
			const item = {
				'version': 0,
				'itemType': 'book',
				'title': 'My Amazing Book'
			};

			fetchMock.post(({url}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items'));
				return true;
			}, {
				headers: {
					'Last-Modified-Version': 1337
				},
				body: {
					...multiSuccessWriteResponseFixture,
					successful: {
						"0": {
							data: {
								...item,
								version: 1337,
								key: 'AZBCAADA',
								dateAdded: "2018-07-05T09:24:36Z",
								dateModified: "2018-07-05T09:24:36Z",
								tags: [],
								relations: {}
							}
						}
					}
				}
			});

			const response = await request({
				method: 'post',
				body: [item],
				resource: {
					library: 'u475425',
					items: null
				}
			});
			assert.instanceOf(response, MultiWriteResponse);
			assert.strictEqual(response.getResponseType(), 'MultiWriteResponse');
			assert.isOk(response.isSuccess());
			assert.strictEqual(response.getData()[0].key, 'AZBCAADA');
			assert.strictEqual(response.getData()[0].title, 'My Amazing Book');
			assert.isNull(response.getMeta()[0]);
			assert.isNull(response.getLinks()[0]);
		});

		it('should post multiple items and handle mixed response', () => {
			const book = {
				'key': 'ABCD1111',
				'version': 0,
				'itemType': 'book',
				'title': 'My Amazing Book'
			};

			const bug1 = {
				'key': 'ABCD4444',
				'version': 0
			}

			const paper = {
				'key': 'ABCD2222',
				'version': 0,
				'itemType': 'journalArticle',
				'title': 'My super paper'
			};

			const bug2 = {
				'key': 'ABCD5555',
				'version': 0
			}

			const unchanged = {
				'key': 'ABCD3333',
				'version': 0,
				'itemType': 'journalArticle',
				'title': 'My super paper'
			};

			const serverSideData = {
				dateAdded: "2018-07-05T09:24:36Z",
				dateModified: "2018-07-05T09:24:36Z",
				tags: [],
				relations: {}
			};

			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items'));
				assert.strictEqual(opts.method, 'post');
				assert.propertyVal(opts.headers, 'content-type', 'application/json');
				return true;
			}, {
				headers: {
					'Last-Modified-Version': 1337
				},
				body: {
					...multiMixedWriteResponseFixture,
					"successful": {
						// add server side data to one of the responses
						"0": {
							data: {
								...book, ...serverSideData
							},
							meta: {
								parsedDate: "1987"
							},
							links: {},
						}
					}
				}
			});

			return request({
				method: 'post',
				body: [book, bug1, paper, bug2, unchanged],
				resource: {
					library: 'u475425',
					items: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiWriteResponse);
				assert.strictEqual(response.getVersion(), 1337);
				assert.isNotOk(response.isSuccess());

				assert.strictEqual(response.getData().length, 5);
				assert.strictEqual(response.getData()[0].version, 1337); // successful
				assert.strictEqual(response.getData()[1].version, 0); // failed
				assert.strictEqual(response.getData()[4].version, 0); // unchanged

				assert.strictEqual(response.getErrors()[1].message, 'Bad input');
				assert.strictEqual(response.getErrors()[3].message, 'Bad input');

				assert.strictEqual(response.getEntityByIndex(0).dateModified, serverSideData.dateModified);
				assert.notProperty(response.getEntityByIndex(0), 'meta');
				assert.strictEqual(response.getEntityByIndex('2').key, 'ABCD2222');
				assert.strictEqual(response.getEntityByIndex(2).version, 1337);
				assert.strictEqual(response.getEntityByIndex(4).key, 'ABCD3333');
				assert.strictEqual(response.getEntityByIndex(4).version, 0);

				assert.strictEqual(response.getMeta()[0].parsedDate, "1987");
				assert.strictEqual(response.getMeta()[2], null);
				assert.deepEqual(response.getLinks()[0], {});
				assert.strictEqual(response.getLinks()[2], null);

				assert.throws(response.getEntityByIndex.bind(response, 1), /400: Bad input/);
				assert.throws(response.getEntityByIndex.bind(response, 10), /Index 10 is not present in the response/);
				assert.throws(response.getEntityByKey.bind(response, 'ABCD5555'), /400: Bad input/);
				assert.throws(response.getEntityByKey.bind(response, 'LORE1234'), /Key LORE1234 is not present in the request/);
			});
		});

		it('should update put a single, complete item', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/ABCD1111'));
				assert.strictEqual(opts.method, 'put');
				assert.propertyVal(opts.headers, 'content-type', 'application/json');
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 42
				}
			});

			const book = {
				'key': 'ABCD1111',
				'version': 41,
				'itemType': 'book',
				'title': 'My Amazing Book'
			};

			return request({
				method: 'put',
				body: book,
				resource: {
					library: 'u475425',
					items: 'ABCD1111'
				}
			}).then(response => {
				assert.instanceOf(response, SingleWriteResponse);
				assert.strictEqual(response.getResponseType(), 'SingleWriteResponse');
				assert.strictEqual(response.getVersion(), 42);
				assert.strictEqual(response.getData().version, 42);
				assert.strictEqual(response.getData().key, 'ABCD1111');
				assert.strictEqual(response.response.status, 204);
				assert.isNull(response.raw);
			});
		});

		it('should patch a single item', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/ABCD1111'));
				assert.strictEqual(opts.method, 'patch');
				assert.propertyVal(opts.headers, 'content-type', 'application/json');
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 42
				}
			});

			const patch = {
				'version': 41,
				'title': 'My Amazing Book'
			};

			return request({
				method: 'patch',
				body: patch,
				resource: {
					library: 'u475425',
					items: 'ABCD1111'
				}
			}).then(response => {
				assert.instanceOf(response, SingleWriteResponse);
				assert.strictEqual(response.getVersion(), 42);
				assert.strictEqual(response.getData().version, 42);
				assert.strictEqual(response.getData().title, 'My Amazing Book');
				assert.strictEqual(response.response.status, 204);
				assert.isNull(response.raw);
			});
		});

		it('should delete a single item', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/ABCD1111'));
				assert.strictEqual(opts.method, 'delete');
				assert.notProperty(opts.headers, 'content-type');
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 43
				}
			});

			return request({
				method: 'delete',
				ifUnmodifiedSinceVersion: 42,
				resource: {
					library: 'u475425',
					items: 'ABCD1111'
				}
			}).then(response => {
				assert.instanceOf(response, DeleteResponse);
				assert.strictEqual(response.getResponseType(), 'DeleteResponse');
				assert.strictEqual(response.getVersion(), 43);
				assert.strictEqual(response.response.status, 204);
				assert.isNull(response.raw);
			});
		});

		it('should delete multiple items', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.strictEqual(opts.method, 'delete');
				let parsedUrl = new URL(url);
				parsedUrl = parsedUrl.search.slice(1);
				parsedUrl = parsedUrl.split('&');
				assert.isOk(parsedUrl.includes('itemKey=ABCD1111%2CABCD2222%2CABCD3333'));
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 100
				}
			});

			return request({
				method: 'delete',
				ifUnmodifiedSinceVersion: 99,
				itemKey: ['ABCD1111', 'ABCD2222', 'ABCD3333'],
				resource: {
					library: 'u475425'
				}
			}).then(response => {
				assert.instanceOf(response, DeleteResponse);
				assert.strictEqual(response.getVersion(), 100);
				assert.strictEqual(response.response.status, 204);
				assert.isNull(response.raw);
			});
		});

		it('should post updated library settings', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/settings'));
				assert.strictEqual(opts.method, 'post');
				assert.equal(opts.body, JSON.stringify(newSettings));
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 3483
				}
			});

			const newSettings = {
				tagColors: {
					value: [{
						"name": "test-tag",
						"color": "#ffcc00"
					}]
				}
			};

			return request({
				method: 'post',
				body: newSettings,
				resource: {
					library: 'u475425',
					settings: null
				}
			}).then(response => {
				assert.instanceOf(response, SingleWriteResponse);
				assert.strictEqual(response.getResponseType(), 'SingleWriteResponse');
				assert.strictEqual(response.response.status, 204);
			});
		});

		it('should put individual updated keys into library settings', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/settings/tagColors'));
				assert.strictEqual(opts.method, 'put');
				assert.equal(opts.body, JSON.stringify(newSettings));
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 3483
				}
			});

			const newSettings = {
				value: [{
					"name": "test-tag",
					"color": "#ffcc00"
				}]
			};

			return request({
				method: 'put',
				body: newSettings,
				resource: {
					library: 'u475425',
					settings: 'tagColors'
				}
			}).then(response => {
				assert.instanceOf(response, SingleWriteResponse);
				assert.strictEqual(response.getResponseType(), 'SingleWriteResponse');
				assert.strictEqual(response.response.status, 204);
			});
		});

		it('should delete individual keys from library settings', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/settings/tagColors'));
				assert.strictEqual(opts.method, 'delete');
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 1234
				}
			});

			return request({
				method: 'delete',
				resource: {
					library: 'u475425',
					settings: 'tagColors'
				}
			}).then(response => {
				assert.instanceOf(response, DeleteResponse);
				assert.strictEqual(response.getVersion(), 1234);
				assert.strictEqual(response.response.status, 204);
				assert.isNull(response.raw);
			});
		});

		it('should delete multiple tags using a single query parameter', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/tags'));
				assert.strictEqual(opts.method, 'delete');
				assert.include(url, `tag=${encodeURIComponent('foo || bar')}`);
				assert.lengthOf(new URL(url).searchParams.getAll('tag'), 1);
				return true;
			}, {
				status: 204,
				headers: {
					'Last-Modified-Version': 1234
				}
			});

			return request({
				method: 'delete',
				resource: {
					library: 'u475425',
					tags: null
				},
				tag: 'foo || bar'
			}).then(response => {
				assert.instanceOf(response, DeleteResponse);
				assert.strictEqual(response.getVersion(), 1234);
				assert.strictEqual(response.response.status, 204);
			});
		});

		it('should override default headers based on config', () => {
			fetchMock.route(
				({ options: opts}) => {
					assert.property(opts, 'headers');
					assert.strictEqual(opts.method, 'put');
					assert.strictEqual(opts.headers['content-type'], 'text-plain');
					return true;
				}, {}
			);

			return request({
				method: 'put',
				body: '',
				resource: {
					library: 'u475425',
					settings: 'test'
				},
				'contentType': 'text-plain'
			});
		});
	});

	describe('Failing write & delete requests', () => {
		it('should throw ErrorResponse for error post responses', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/ABCD1111'));
				assert.strictEqual(opts.method, 'put');
				return true;
			}, {
				status: 400,
				body: 'Uploaded data must be a JSON array'
			});

			return request({
				method: 'put',
				body: {},
				resource: {
					library: 'u475425',
					items: 'ABCD1111'
				}
			}).then(() => {
				throw new Error('fail');
			}).catch(error => {
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.message, '400: Bad Request');
				assert.strictEqual(error.reason, 'Uploaded data must be a JSON array');
			})
		});

		it('should throw ErrorResponse for error put responses', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/ABCD1111'));
				assert.strictEqual(opts.method, 'put');
				return true;
			}, {
				headers: {
					'Last-Modified-Version': 41
				},
				status: 412,
				body: 'Item has been modified since specified version (expected 42, found 41)'
			});

			return request({
				method: 'put',
				body: {},
				resource: {
					library: 'u475425',
					items: 'ABCD1111'
				}
			}).then(() => {
				throw new Error('fail');
			}).catch(error => {
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.message, '412: Precondition Failed');
				assert.strictEqual(error.reason, 'Item has been modified since specified version (expected 42, found 41)');
				assert.strictEqual(error.getVersion(), 41);
			})
		});

		it('should forward previous response if present (play nicely with other executors)', () => {
			const previousResponse = new ApiResponse({foo: 'bar'}, {}, {});
			return request({
				method: 'get',
				resource: {
					library: 'u475425',
					items: 'ABCD1111'
				},
				response: previousResponse
			}).then(response => {
				assert.strictEqual(response.getData().foo, 'bar');
			});
		});
	});

	describe('Local API authorization', () => {
		const localAuthorizeRequest = {
			apiScheme: 'http',
			apiAuthorityPart: 'localhost:23119',
			apiPath: 'api/',
			method: 'post',
			appName: 'Test App',
			zoteroServerID: '4X1XABCD',
			resource: { authorize: null }
		};

		it('should obtain the server ID from a bare API root request', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.strictEqual(url, 'http://localhost:23119/api/?format=json');
				assert.strictEqual(opts.method, 'get');
				return true;
			}, {
				headers: { 'Content-Type': 'text/plain', 'Zotero-Server-ID': '4X1XABCD' },
				body: 'Nothing to see here.'
			});

			return request({
				apiScheme: 'http',
				apiAuthorityPart: 'localhost:23119',
				apiPath: 'api/',
				resource: {}
			}).then(response => {
				assert.instanceOf(response, ApiResponse);
				assert.isNull(response.getData());
				assert.strictEqual(response.getServerID(), '4X1XABCD');
			});
		});

		it('should post an authorization request to the local API', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('http://localhost:23119/api/local/authorize'));
				assert.strictEqual(opts.method, 'post');
				// fetch-mock v12 normalizes header names to lowercase
				assert.strictEqual(opts.headers['zotero-server-id'], '4X1XABCD');
				assert.strictEqual(opts.headers['content-type'], 'application/json');
				assert.deepEqual(JSON.parse(opts.body), { appName: 'Test App' });
				return true;
			}, {
				headers: { 'Zotero-Server-ID': '4X1XABCD' },
				body: { key: 'abcdef1234567890abcdef1234567890', remember: false }
			});

			return request(localAuthorizeRequest).then(response => {
				assert.instanceOf(response, AuthorizeResponse);
				assert.strictEqual(response.getResponseType(), 'AuthorizeResponse');
				assert.strictEqual(response.getKey(), 'abcdef1234567890abcdef1234567890');
				assert.strictEqual(response.isRemembered(), false);
				assert.strictEqual(response.getServerID(), '4X1XABCD');
				assert.deepEqual(response.getData(), { key: 'abcdef1234567890abcdef1234567890', remember: false });
			});
		});

		it('should report a persistent key as remembered', () => {
			fetchMock.route('begin:http://localhost:23119/api/local/authorize', {
				body: { key: 'abcdef1234567890abcdef1234567890', remember: true }
			});

			return request(localAuthorizeRequest).then(response => {
				assert.instanceOf(response, AuthorizeResponse);
				assert.strictEqual(response.getKey(), 'abcdef1234567890abcdef1234567890');
				assert.strictEqual(response.isRemembered(), true);
			});
		});

		it('should throw ErrorResponse when authorization is denied', () => {
			fetchMock.route('begin:http://localhost:23119/api/local/authorize', {
				status: 403,
				body: { denied: true }
			});

			return request(localAuthorizeRequest).then(() => {
				throw new Error('fail');
			}).catch(error => {
				assert.instanceOf(error, ErrorResponse);
				assert.strictEqual(error.message, '403: Forbidden');
				assert.strictEqual(error.reason, '{"denied":true}');
			});
		});

		it('should detect invalid config: body and appName', () => {
			return request({
				...localAuthorizeRequest,
				body: { appName: 'Other App' }
			}).then(() => {
				throw new Error('fail');
			}).catch(error => {
				assert.instanceOf(error, Error);
				assert.match(error.toString(), /Cannot use both "appName" and "body" in a single request./);
			})
		});
	});

	describe('File upload', () => {
		let fileUploadRequest = {
			method: 'post',
			resource: {
				library: 'u475425',
				items: 'ABCD1111',
				file: null
			},
			format: null,
			file: FILE,
			body: undefined,
			fileName: FILE_NAME,
			contentType: 'application/x-www-form-urlencoded',
			zoteroApiKey: API_KEY
		};

		let fileUploadZipRequest = {
			...fileUploadRequest,
			md5sum: INNER_FILE_MD5,
			mtime: 12345,
			zipFilename: 'ABCD1111.zip',
		};

		let filePatchFullRequest = {
			method: 'post',
			resource: {
				library: 'u475425',
				items: 'ABCD1111',
				file: null
			},
			format: null,
			file: NEW_FILE,
			ifMatch: FILE_MD5, // old file's md5
			body: undefined,
			fileName: FILE_NAME,
			contentType: 'application/x-www-form-urlencoded',
			zoteroApiKey: API_KEY
		};

		let filePatchPartialRequest = {
			method: 'patch',
			resource: {
				library: 'u475425',
				items: 'ABCD1111',
				file: null
			},
			format: null,
			file: NEW_FILE,
			ifMatch: FILE_MD5, // old file's md5
			body: undefined,
			fileName: FILE_NAME,
			contentType: 'application/x-www-form-urlencoded',
			filePatch: FILE_PATCH,
			algorithm: 'xdelta',
			zoteroApiKey: API_KEY
		};

		describe('Retry-After and Backoff', () => {
			const fileUrl = 'begin:https://api.zotero.org/users/475425/items/ABCD1111/file';
			const storageUrl = 'https://storage.zotero.org';
			const authorization = (headers = {}) => ({
				headers,
				body: {
					url: storageUrl,
					contentType: 'text/plain',
					prefix: 'some prefix',
					suffix: 'some suffix',
					uploadKey: 'some key',
				},
			});
			const inSequence = responses => () => responses.shift();

			it('should retry each API request of a file upload after Retry-After, each with its own allowance', async () => {
				fetchMock.route(fileUrl, inSequence([
					withRetryAfter(429, '0'),
					authorization(),
					withRetryAfter(429, '0'),
					{status: 204, headers: {'Last-Modified-Version': 42}},
				]));
				fetchMock.once(storageUrl, {status: 201});
				const response = await request({...fileUploadRequest, retry: 1});
				assert.instanceOf(response, FileUploadResponse);
				assert.strictEqual(response.getVersion(), 42);
				assert.strictEqual(response.options.retryCount, 2);
				assert.lengthOf(fetchMock.callHistory.calls(), 5);
			});

			it('should retry a partial upload after Retry-After', async () => {
				fetchMock.route(fileUrl, inSequence([
					authorization(),
					withRetryAfter(429, '0'),
					{status: 204},
				]));
				const response = await request({...filePatchPartialRequest, retry: 1});
				assert.instanceOf(response, FileUploadResponse);
				assert.strictEqual(response.options.retryCount, 1);
				const patchCalls = fetchMock.callHistory.calls().filter(({options}) => options.method === 'patch');
				assert.lengthOf(patchCalls, 2);
			});

			it('should not retry upload registration after a transient error', async () => {
				fetchMock.route(fileUrl, inSequence([authorization(), {status: 500, body: 'Nope'}]));
				fetchMock.once(storageUrl, {status: 201});
				const error = await requestError({...fileUploadRequest, retry: 2, retryDelay: 0});
				assert.instanceOf(error, ErrorResponse);
				assert.match(error.message, /^Upload stage 3: 500/);
				assert.lengthOf(fetchMock.callHistory.calls(), 3);
			});

			it('should not retry a partial upload after a transient error', async () => {
				fetchMock.route(fileUrl, inSequence([authorization(), {status: 500, body: 'Nope'}]));
				const error = await requestError({...filePatchPartialRequest, retry: 2, retryDelay: 0});
				assert.instanceOf(error, ErrorResponse);
				assert.match(error.message, /^Upload stage 2: 500/);
				assert.lengthOf(fetchMock.callHistory.calls(), 2);
			});

			it('should not retry the upload to storage', async () => {
				fetchMock.route(fileUrl, inSequence([authorization()]));
				fetchMock.route(storageUrl, withRetryAfter(503, '0'));
				const error = await requestError({...fileUploadRequest, retry: 2});
				assert.instanceOf(error, ErrorResponse);
				assert.match(error.message, /^Upload stage 2: 503/);
				assert.lengthOf(fetchMock.callHistory.calls(), 2);
			});

			it('should expose Backoff from the latest API response of a full upload', async () => {
				fetchMock.route(fileUrl, inSequence([
					authorization({'Backoff': '10'}),
					{status: 204, headers: {'Backoff': '20'}},
				]));
				fetchMock.once(storageUrl, {status: 201});
				const response = await request({...fileUploadRequest});
				assert.strictEqual(response.getBackoff(), 20);
			});

			it('should expose Backoff from the latest API response of a partial upload', async () => {
				fetchMock.route(fileUrl, inSequence([
					authorization({'Backoff': '10'}),
					{status: 204, headers: {'Backoff': '20'}},
				]));
				const response = await request({...filePatchPartialRequest});
				assert.strictEqual(response.getBackoff(), 20);
			});

			it('should expose Backoff from the authorization response when the file already exists', async () => {
				fetchMock.route(fileUrl, {headers: {'Backoff': '10'}, body: {exists: 1}});
				const response = await request({...fileUploadRequest});
				assert.strictEqual(response.getBackoff(), 10);
			});

			it('should return null when no API response of a file upload has a Backoff header', async () => {
				fetchMock.route(fileUrl, inSequence([authorization(), {status: 204}]));
				fetchMock.once(storageUrl, {status: 201});
				const response = await request({...fileUploadRequest});
				assert.isNull(response.getBackoff());
			});
		});

		it('should upload a new file', () => {
			let counter = 0;
			fetchMock.route('https://api.zotero.org/users/475425/items/ABCD1111/file', ({url, options}) => {
				let config = options.body.split('&').reduce(
					(acc, val) => {
						acc[val.split('=')[0]] = val.split('=')[1];
						return acc
					}, {}
				);
				switch (counter++) {
					case 0:
						// first request: upload authorization
						assert.propertyVal(config, 'md5', FILE_MD5);
						assert.propertyVal(config, 'filename', FILE_NAME);
						assert.propertyVal(config, 'filesize', FILE.byteLength.toString());
						assert.property(config, 'mtime');
						return {
							'url': 'https://storage.zotero.org',
							'contentType': 'text/plain',
							'prefix': 'some prefix',
							'suffix': 'some suffix',
							'uploadKey': 'some key',
						};
					case 1:
						// final request: register upload
						assert.propertyVal(config, 'upload', 'some key');
						return {
							status: 204,
							headers: {
								'Last-Modified-Version': 42
							}
						};
					default:
						throw (new Error(`This is ${counter + 1} request to ${url}. Only expected 2 requests.`));
				}
			});
			// second request: upload file to storage
			fetchMock.once('https://storage.zotero.org', ({ options}) => {
				assert.strictEqual(counter, 1);
				assert.strictEqual(options.body.byteLength, 33);
				return {
					status: 201
				};
			});
			return request({...fileUploadRequest}).then(response => {
				assert.instanceOf(response, FileUploadResponse);
				assert.strictEqual(response.getResponseType(), 'FileUploadResponse');
				assert.strictEqual(response.getVersion(), 42);
				assert.isNotOk(response.getData().exists);
			});
		});

		it('should update a file, using partial upload', () => {
			let counter = 0;
			fetchMock.route('begin:https://api.zotero.org/users/475425/items/ABCD1111/file', ({url, options}) => {
				const config = (counter === 0 || counter === 2) && options.body.split('&').reduce(
					(acc, val) => {
						acc[val.split('=')[0]] = val.split('=')[1];
						return acc
					}, {}
				);
				const parsedUrl = new URL(url);
				assert.strictEqual(options.headers['zotero-api-key'], API_KEY);
				switch (counter++) {
					case 0:
						// first request: upload authorization
						assert.strictEqual(options.method, 'post');
						assert.strictEqual(options.headers['if-match'], FILE_MD5);
						assert.strictEqual(options.headers['content-type'], 'application/x-www-form-urlencoded');
						assert.propertyVal(config, 'md5', NEW_FILE_MD5);
						assert.propertyVal(config, 'filename', FILE_NAME);
						assert.propertyVal(config, 'filesize', NEW_FILE.byteLength.toString());
						assert.property(config, 'mtime');
						return {
							body: {
								'url': 'https://storage.zotero.org',
								'contentType': 'text/plain',
								'prefix': 'some prefix',
								'suffix': 'some suffix',
								'uploadKey': 'some key',
							}
						};
					case 1:
						// second (last) request: upload file patch
						assert.strictEqual(options.method, 'patch');
						assert.strictEqual(parsedUrl.searchParams.get('algorithm'), 'xdelta');
						assert.strictEqual(parsedUrl.searchParams.get('upload'), 'some key');
						assert.strictEqual(options.headers['if-match'], FILE_MD5);
						assert.strictEqual(options.body.byteLength, 28); // xdelta patch size
						return {
							status: 204,
							headers: {
								'Last-Modified-Version': 43
							}
						};
					default:
						throw (new Error(`Counted ${counter} requests to ${url}. Only expected 2 requests.`));
				}
			});
			return request(filePatchPartialRequest).then(response => {
				assert.instanceOf(response, FileUploadResponse);
				assert.strictEqual(response.getResponseType(), 'FileUploadResponse');
				assert.strictEqual(response.getVersion(), 43);
				assert.isNotOk(response.getData().exists);
			});
		});

		it('should update a file, using full upload', () => {
			let counter = 0;
			fetchMock.route('https://api.zotero.org/users/475425/items/ABCD1111/file', ({url, options}) => {
				let config = options.body.split('&').reduce(
					(acc, val) => {
						acc[val.split('=')[0]] = val.split('=')[1];
						return acc
					}, {}
				);
				switch (counter++) {
					case 0:
						// first request: upload authorization
						assert.strictEqual(options.method, 'post');
						assert.strictEqual(options.headers['if-match'], FILE_MD5);
						assert.strictEqual(options.headers['content-type'], 'application/x-www-form-urlencoded');
						assert.propertyVal(config, 'md5', NEW_FILE_MD5);
						assert.propertyVal(config, 'filename', FILE_NAME);
						assert.propertyVal(config, 'filesize', NEW_FILE.byteLength.toString());
						assert.property(config, 'mtime');
						return {
							'url': 'https://storage.zotero.org',
							'contentType': 'text/plain',
							'prefix': 'some prefix',
							'suffix': 'some suffix',
							'uploadKey': 'some key',
						};
					case 1:
						assert.propertyVal(config, 'upload', 'some key');
						return {
							status: 204,
							headers: {
								'Last-Modified-Version': 42
							}
						};
					default:
						throw (new Error(`Counted ${counter} requests to ${url}. Only expected 2 requests.`));
				}
			});
			fetchMock.once('https://storage.zotero.org', ({ options}) => {
				assert.strictEqual(counter, 1);
				assert.strictEqual(options.body.byteLength, NEW_FILE.byteLength + 'some prefix'.length + 'some suffix'.length);
				return {
					status: 201
				};
			});
			return request({...filePatchFullRequest}).then(response => {
				assert.instanceOf(response, FileUploadResponse);
				assert.strictEqual(response.getResponseType(), 'FileUploadResponse');
				assert.strictEqual(response.getVersion(), 42);
				assert.isNotOk(response.getData().exists);
			});
		});

		it('should handle { exists: 1 } response in stage 1', () => {
			fetchMock.once('https://api.zotero.org/users/475425/items/ABCD1111/file', {
				headers: {
					'Last-Modified-Version': 42,
				},
				body: {exists: 1}
			});
			return request({...fileUploadRequest})
				.then(response => {
					assert.instanceOf(response, FileUploadResponse);
					assert.strictEqual(response.getVersion(), 42);
					assert.isOk(response.getData().exists);
				});
		});

		it('should append zipMD5/zipFilename to body and surface inner md5 on response when zipFilename is set', () => {
			// FILE_MD5 is the SparkMD5 hash of FILE (asserted by the existing upload tests),
			// so when FILE is treated as the wrapper bytes its zipMD5 equals FILE_MD5.
			fetchMock.once('https://api.zotero.org/users/475425/items/ABCD1111/file', ({options}) => {
				assert.strictEqual(
					options.body,
					`md5=${INNER_FILE_MD5}&filename=${FILE_NAME}&filesize=${FILE.byteLength}&mtime=12345&zipMD5=${FILE_MD5}&zipFilename=ABCD1111.zip`
				);
				return {
					headers: { 'Last-Modified-Version': 42 },
					body: { exists: 1 }
				};
			});
			return request({...fileUploadZipRequest})
				.then(response => {
					assert.instanceOf(response, FileUploadResponse);
					assert.strictEqual(response.getVersion(), 42);
					assert.strictEqual(response.getData().md5sum, INNER_FILE_MD5);
					assert.notStrictEqual(response.getData().md5sum, FILE_MD5);
				});
		});

		it('should detect invalid config: body and file', () => {
			return request({
				...fileUploadRequest,
				body: 'should not be here'
			}).then(() => {
				throw new Error('fail');
			}).catch(error => {
				assert.instanceOf(error, Error);
				assert.match(error.toString(), /Cannot use both "file" and "body" in a single request./);
			})
		});

		it('should handle error reponse in stage 1', () => {
			fetchMock.route('https://api.zotero.org/users/475425/items/ABCD1111/file', {
				status: 409,
				body: 'The target library is locked.'
			});
			return request({...fileUploadRequest})
				.then(() => {
					throw new Error('fail');
				}).catch(error => {
					assert.instanceOf(error, ErrorResponse);
					assert.strictEqual(error.message, 'Upload stage 1: 409: Conflict');
					assert.strictEqual(error.reason, 'The target library is locked.');
				});
		});
		it('should handle error reponse in stage 2', () => {
			fetchMock.route('https://api.zotero.org/users/475425/items/ABCD1111/file', {
				'url': 'https://storage.zotero.org',
				'contentType': 'text/plain',
				'prefix': 'some prefix',
				'suffix': 'some suffix',
				'uploadKey': 'some key',
			});
			fetchMock.once('https://storage.zotero.org', {
				status: 400,
				body: 'Something wrong'
			});
			return request({...fileUploadRequest})
				.then(() => {
					throw new Error('fail');
				}).catch(error => {
					assert.instanceOf(error, ErrorResponse);
					assert.strictEqual(error.message, 'Upload stage 2: 400: Bad Request');
					assert.strictEqual(error.reason, 'Something wrong');
				});
		});
		it('should handle error reponse in stage 3', () => {
			let counter = 0;
			fetchMock.route('https://api.zotero.org/users/475425/items/ABCD1111/file', () => {
				return counter++ === 0 ? {
					'url': 'https://storage.zotero.org',
					'contentType': 'text/plain',
					'prefix': 'some prefix',
					'suffix': 'some suffix',
					'uploadKey': 'some key',
				} : {
					status: 412,
					body: 'The file has changed remotely since retrieval'
				}
			});
			fetchMock.once('https://storage.zotero.org', {
				status: 201
			});
			return request({...fileUploadRequest})
				.then(() => {
					throw new Error('fail');
				}).catch(error => {
					assert.instanceOf(error, ErrorResponse);
					assert.strictEqual(error.message, 'Upload stage 3: 412: Precondition Failed');
					assert.strictEqual(error.reason, 'The file has changed remotely since retrieval');
				});
		});

		it('should not send register request when upload to storage fails', () => {
			let apiCallCount = 0;
			fetchMock.route('https://api.zotero.org/users/475425/items/ABCD1111/file', () => {
				apiCallCount++;
				return {
					'url': 'https://storage.zotero.org',
					'contentType': 'text/plain',
					'prefix': 'some prefix',
					'suffix': 'some suffix',
					'uploadKey': 'some key',
				};
			});
			fetchMock.once('https://storage.zotero.org', {
				status: 400,
				body: 'Upload failed'
			});
			return request({...fileUploadRequest})
				.then(() => { throw new Error('fail'); })
				.catch(error => {
					assert.instanceOf(error, ErrorResponse);
					assert.strictEqual(error.message, 'Upload stage 2: 400: Bad Request');
					// only 1 API call (auth), register request must not have been sent
					assert.strictEqual(apiCallCount, 1);
				});
		});

		it('should produce correct upload body from prefix, binary file, and suffix', () => {
			const UPLOAD_PREFIX = 'some prefix';
			const UPLOAD_SUFFIX = 'some suffix';
			// From https://evanhahn.com/worlds-smallest-png/ by Evan Hahn (Unlicense)
			const pngArrayBuffer = new Uint8Array([
				0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
				0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
				0x01, 0x00, 0x00, 0x00, 0x00, 0x37, 0x6e, 0xf9, 0x24, 0x00, 0x00, 0x00,
				0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x01, 0x63, 0x60, 0x00, 0x00, 0x00,
				0x02, 0x00, 0x01, 0x73, 0x75, 0x01, 0x18, 0x00, 0x00, 0x00, 0x00, 0x49,
				0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
			]).buffer;

			let counter = 0;
			fetchMock.route('https://api.zotero.org/users/475425/items/ABCD1111/file', () => {
				switch (counter++) {
					case 0:
						return {
							'url': 'https://storage.zotero.org',
							'contentType': 'text/plain',
							'prefix': UPLOAD_PREFIX,
							'suffix': UPLOAD_SUFFIX,
							'uploadKey': 'some key',
						};
					case 1:
						return {
							status: 204,
							headers: {'Last-Modified-Version': 42}
						};
				}
			});
			fetchMock.once('https://storage.zotero.org', ({options}) => {
				const uploaded = new Uint8Array(/** @type {ArrayBuffer} */ (options.body));
				const prefixBytes = new TextEncoder().encode(UPLOAD_PREFIX);
				const suffixBytes = new TextEncoder().encode(UPLOAD_SUFFIX);
				const fileBytes = new Uint8Array(pngArrayBuffer);

				// verify total length
				const expectedLength = prefixBytes.length + fileBytes.length + suffixBytes.length;
				assert.strictEqual(uploaded.byteLength, expectedLength);

				// verify prefix region
				const actualPrefix = uploaded.slice(0, prefixBytes.length);
				assert.deepEqual(Array.from(actualPrefix), Array.from(prefixBytes));

				// verify file region -- binary PNG bytes must survive intact
				const actualFile = uploaded.slice(prefixBytes.length, prefixBytes.length + fileBytes.length);
				assert.deepEqual(Array.from(actualFile), Array.from(fileBytes));

				// verify suffix region
				const actualSuffix = uploaded.slice(prefixBytes.length + fileBytes.length);
				assert.deepEqual(Array.from(actualSuffix), Array.from(suffixBytes));

				return {status: 201};
			});
			return request({
				...fileUploadRequest,
				file: pngArrayBuffer,
			}).then(response => {
				assert.instanceOf(response, FileUploadResponse);
			});
		});

		it('should use user-provided mtime in file upload auth request', () => {
			const USER_MTIME = 1234567890;
			fetchMock.once('https://api.zotero.org/users/475425/items/ABCD1111/file', ({options}) => {
				const config = options.body.split('&').reduce((acc, val) => {
					acc[val.split('=')[0]] = val.split('=')[1];
					return acc;
				}, {});
				assert.strictEqual(config.mtime, USER_MTIME.toString());
				return {
					headers: {'Last-Modified-Version': 42},
					body: {exists: 1}
				};
			});
			return request({...fileUploadRequest, mtime: USER_MTIME}).then(response => {
				assert.instanceOf(response, FileUploadResponse);
				assert.strictEqual(response.getVersion(), 42);
			});
		});

		let fileRegisterRequest = {
			method: 'post',
			resource: {
				library: 'u475425',
				items: 'ABCD1111',
				file: null
			},
			body: undefined,
			contentType: 'application/x-www-form-urlencoded',
			fileName: FILE_NAME,
			fileSize: 424242,
			format: null,
			md5sum: '9edb2ca32f7b57662acbc112a80cc59d',
			mtime: 12345,
			uploadRegisterOnly: true,
		};

		let fileRegisterZipRequest = {
			...fileRegisterRequest,
			zipMD5: 'aabbccddeeff00112233445566778899',
			zipFilename: 'ABCD1111.zip',
		};

		it('should only attempt to register file if requested', () => {
			fetchMock.once('https://api.zotero.org/users/475425/items/ABCD1111/file', ({ options}) => {
				assert.strictEqual(options.body, 'md5=9edb2ca32f7b57662acbc112a80cc59d&filename=test.txt&filesize=424242&mtime=12345');
				return {
					headers: {
						'Last-Modified-Version': 42,
					},
					body: {exists: 1}
				};
			});

			return request({...fileRegisterRequest})
				.then(response => {
					assert.instanceOf(response, FileUploadResponse);
					assert.strictEqual(response.getVersion(), 42);
					assert.isOk(response.getData().exists);
				});
		});

		it('should append zipMD5/zipFilename to body when register-only request includes them', () => {
			fetchMock.once('https://api.zotero.org/users/475425/items/ABCD1111/file', ({ options }) => {
				assert.strictEqual(
					options.body,
					'md5=9edb2ca32f7b57662acbc112a80cc59d&filename=test.txt&filesize=424242&mtime=12345&zipMD5=aabbccddeeff00112233445566778899&zipFilename=ABCD1111.zip'
				);
				return {
					headers: {
						'Last-Modified-Version': 42,
					},
					body: {exists: 1}
				};
			});

			return request({...fileRegisterZipRequest})
				.then(response => {
					assert.instanceOf(response, FileUploadResponse);
					assert.strictEqual(response.getVersion(), 42);
					assert.isOk(response.getData().exists);
				});
		});

		it('should handle error if attempting to register file that does not exist', () => {
			fetchMock.once('https://api.zotero.org/users/475425/items/ABCD1111/file', {
				'url': 'https://storage.zotero.org',
				'contentType': 'text/plain',
				'prefix': 'some prefix',
				'suffix': 'some suffix',
				'uploadKey': 'some key',
			});
			return request({...fileRegisterRequest})
				.then(() => {
					throw new Error('fail');
				}).catch(error => {
					assert.instanceOf(error, ErrorResponse);
					assert.strictEqual(error.message, 'API did not recognize provided file meta.');
					assert.strictEqual(error.reason, 'Attempted to register existing file, but API did not recognize provided file meta.');
				});
		});
	});
	describe("File download", () => {
		it('should download a file', () => {
			fetchMock.get('https://api.zotero.org/users/475425/items/ABCD1111/file', {
				headers: {
					contentType: 'text/plain'
				},
				body: 'lorem ipsum'
			});
			return request({
				method: 'get',
				format: null,
				resource: {
					library: 'u475425',
					items: 'ABCD1111',
					file: null
				}
			}).then(response => {
				assert.instanceOf(response, FileDownloadResponse);
				assert.strictEqual(response.getResponseType(), 'FileDownloadResponse');
				assert.strictEqual(response.getData().byteLength, 11);
				assert.strictEqual(
					Array.from(
						(new Uint8ClampedArray(response.getData())))
						.map(b => String.fromCharCode(b))
						.join(''),
					'lorem ipsum'
				);
			});
		});
		it('should obtain a temporary, authorised file url', () => {
			fetchMock.get('https://api.zotero.org/users/475425/items/ABCD1111/file/view/url', {
				status: 200,
				headers: {
					contentType: 'text/plain'
				},
				body: 'https://files.zotero.org/some-file\n'
			});
			return request({
				method: 'get',
				format: null,
				resource: {
					library: 'u475425',
					items: 'ABCD1111',
					fileUrl: null
				}
			}).then(response => {
				assert.instanceOf(response, FileUrlResponse);
				assert.strictEqual(response.getResponseType(), 'FileUrlResponse');
				assert.strictEqual(response.getData(), 'https://files.zotero.org/some-file');
				assert.isNull(response.getVersion());
			});
		});
	})

	describe('Full-text content', () => {
		it('should get full-text content for an item', () => {
			fetchMock.route(
				'begin:https://api.zotero.org/users/475425/items/ABCD1111/fulltext',
				{
					headers: { 'Last-Modified-Version': 42 },
					body: { content: 'Lorem ipsum', indexedPages: 50, totalPages: 50 }
				}
			);

			return request({
				resource: {
					library: 'u475425',
					items: 'ABCD1111',
					fulltext: null
				}
			}).then(response => {
				assert.instanceOf(response, SingleReadResponse);
				assert.strictEqual(response.getVersion(), 42);
				assert.deepEqual(response.getData(), { content: 'Lorem ipsum', indexedPages: 50, totalPages: 50 });
			});
		});

		it('should write full-text content for an item', () => {
			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/items/ABCD1111/fulltext'));
				assert.strictEqual(opts.method, 'put');
				assert.deepEqual(JSON.parse(opts.body), { content: 'Lorem ipsum', indexedChars: 11, totalChars: 11 });
				return true;
			}, {
				status: 204,
				headers: { 'Last-Modified-Version': 43 }
			});

			return request({
				method: 'put',
				body: { content: 'Lorem ipsum', indexedChars: 11, totalChars: 11 },
				resource: {
					library: 'u475425',
					items: 'ABCD1111',
					fulltext: null
				}
			}).then(response => {
				assert.instanceOf(response, SingleWriteResponse);
				assert.strictEqual(response.getVersion(), 43);
				assert.strictEqual(response.getData().content, 'Lorem ipsum');
				assert.strictEqual(response.getData().version, 43);
			});
		});

		it('should get full-text content versions for a library', () => {
			fetchMock.route(({url}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/fulltext'));
				assert.include(url, 'since=5');
				return true;
			}, {
				headers: { 'Last-Modified-Version': 100 },
				body: { 'ABCD1111': 42, 'EFGH2222': 77 }
			});

			return request({
				resource: {
					library: 'u475425',
					fulltext: null
				},
				since: 5
			}).then(response => {
				assert.instanceOf(response, SingleReadResponse);
				assert.strictEqual(response.getVersion(), 100);
				assert.deepEqual(response.getData(), { 'ABCD1111': 42, 'EFGH2222': 77 });
			});
		});

		it('should write full-text content for multiple items', () => {
			const body = [
				{ key: 'ABCD1111', content: 'Lorem', indexedChars: 5, totalChars: 5 },
				{ key: 'EFGH2222', content: 'Ipsum', indexedChars: 5, totalChars: 5 }
			];

			fetchMock.route(({url, options: opts}) => {
				assert.isOk(url.startsWith('https://api.zotero.org/users/475425/fulltext'));
				assert.strictEqual(opts.method, 'post');
				assert.deepEqual(JSON.parse(opts.body), body);
				return true;
			}, {
				headers: { 'Last-Modified-Version': 101 },
				body: { success: { 0: 'ABCD1111', 1: 'EFGH2222' }, unchanged: {}, failed: {} }
			});

			return request({
				method: 'post',
				body,
				resource: {
					library: 'u475425',
					fulltext: null
				}
			}).then(response => {
				assert.instanceOf(response, MultiWriteResponse);
				assert.isOk(response.isSuccess());
				assert.strictEqual(response.getVersion(), 101);
				assert.deepEqual(
					response.getEntityByIndex(0),
					{ key: 'ABCD1111', content: 'Lorem', indexedChars: 5, totalChars: 5, version: 101 }
				);
			});
		});
	});

	describe('Full-text index status', () => {
		it('should report an indexed library without counts', () => {
			fetchMock.get('begin:https://api.zotero.org/users/475425/fulltext/index', {
				status: 200,
				body: { status: 'indexed' }
			});
			return request({
				method: 'get',
				resource: {
					library: 'u475425',
					fulltextIndex: null
				}
			}).then(response => {
				assert.instanceOf(response, FullTextStatusResponse);
				assert.strictEqual(response.getResponseType(), 'FullTextStatusResponse');
				assert.strictEqual(response.getStatus(), 'indexed');
				assert.isNull(response.getIndexedCount());
				assert.isNull(response.getExpectedCount());
				assert.deepEqual(response.getData(), { status: 'indexed' });
				assert.isNull(response.getVersion());
			});
		});

		it('should report a deindexed group library without counts', () => {
			fetchMock.get('begin:https://api.zotero.org/groups/123/fulltext/index', {
				status: 200,
				body: { status: 'deindexed' }
			});
			return request({
				method: 'get',
				resource: {
					library: 'g123',
					fulltextIndex: null
				}
			}).then(response => {
				assert.instanceOf(response, FullTextStatusResponse);
				assert.strictEqual(response.getStatus(), 'deindexed');
				assert.isNull(response.getIndexedCount());
				assert.isNull(response.getExpectedCount());
			});
		});

		it('should report a reindexing library with counts', () => {
			fetchMock.get('begin:https://api.zotero.org/users/475425/fulltext/index', {
				status: 200,
				body: { status: 'reindexing', indexedCount: 3, expectedCount: 10 }
			});
			return request({
				method: 'get',
				resource: {
					library: 'u475425',
					fulltextIndex: null
				}
			}).then(response => {
				assert.instanceOf(response, FullTextStatusResponse);
				assert.strictEqual(response.getStatus(), 'reindexing');
				assert.strictEqual(response.getIndexedCount(), 3);
				assert.strictEqual(response.getExpectedCount(), 10);
			});
		});

		it('should report an incomplete library with counts', () => {
			fetchMock.get('begin:https://api.zotero.org/users/475425/fulltext/index', {
				status: 200,
				body: { status: 'incomplete', indexedCount: 7, expectedCount: 9 }
			});
			return request({
				method: 'get',
				resource: {
					library: 'u475425',
					fulltextIndex: null
				}
			}).then(response => {
				assert.instanceOf(response, FullTextStatusResponse);
				assert.strictEqual(response.getStatus(), 'incomplete');
				assert.strictEqual(response.getIndexedCount(), 7);
				assert.strictEqual(response.getExpectedCount(), 9);
			});
		});

		it('should report null status and counts when fields are absent', () => {
			const response = new FullTextStatusResponse({}, {}, {});
			assert.isNull(response.getStatus());
			assert.isNull(response.getIndexedCount());
			assert.isNull(response.getExpectedCount());
		});
	})

	describe('Configuration', () => {
		it('should honor api configuration', () => {
			fetchMock.route('begin:app://some-other-api.zotero.org:123/prefix/users/475425/items/ABCD1111', 200);
			return request({
				method: 'get',
				resource: {
					library: 'u475425',
					items: 'ABCD1111'
				},
				apiAuthorityPart: 'some-other-api.zotero.org:123',
				apiPath: 'prefix/',
				apiScheme: 'app'
			}).then(() => {
				assert.isOk(fetchMock.callHistory.done());
			});
		});
	});

	describe('Response base class guards', () => {
		it('should return null for getLinks() when response data is null', () => {
			const response = new ApiResponse(null, {}, {});
			assert.isNull(response.getLinks());
		});

		it('should return null for getMeta() when response data is null', () => {
			const response = new ApiResponse(null, {}, {});
			assert.isNull(response.getMeta());
		});

		it('should return null for getServerID() when there is no response or no headers', () => {
			assert.isNull(new ApiResponse(null, {}, null).getServerID());
			assert.isNull(new ApiResponse(null, {}, {}).getServerID());
		});

		it('should return null for getBackoff() and getRetryAfter() when there is no response or no headers', () => {
			assert.isNull(new ApiResponse(null, {}, null).getBackoff());
			assert.isNull(new ApiResponse(null, {}, {}).getBackoff());
			assert.isNull(new PretendResponse({url: '', fetchConfig: {}}, {}, null).getBackoff());
			assert.isNull(new ErrorResponse('', '', null, {}).getBackoff());
			assert.isNull(new ErrorResponse('', '', {}, {}).getRetryAfter());
		});

		it('should return raw entries verbatim from MultiReadResponse#getData() when they have neither data nor tag', () => {
			const response = new MultiReadResponse([{ key: 'ABCD1111' }], {}, {});
			assert.deepEqual(response.getData(), [{ key: 'ABCD1111' }]);
		});

		it('should return null key and false remembered from AuthorizeResponse when response data is null', () => {
			const response = new AuthorizeResponse(null, {}, {});
			assert.isNull(response.getKey());
			assert.isFalse(response.isRemembered());
		});
	});

	describe('Request validation', () => {
		it('rejects invalid request', () => {
			// subcollections() without a parent collection is not a valid endpoint
			assert.throws(
				() => validateRequest({library: 'u475425', subcollections: null}, 'get'),
				'not a recognized endpoint'
			);
			// the valid form (subcollections of a specific collection) is accepted
			assert.doesNotThrow(
				() => validateRequest({library: 'u475425', collections: 'N7W92H48', subcollections: null}, 'get')
			);
		});

		it('accepts a request with no resource on GET only', () => {
			// resource defaults to {} and method to 'get' -- the API root, used to
			// obtain the 'Zotero-Server-ID' header from the local API
			assert.doesNotThrow(() => validateRequest());
			assert.throws(
				() => validateRequest({}, 'post'),
				'not supported'
			);
		});

		it('requires format "versions" on the library-scoped full-text content endpoint', () => {
			const resource = {library: 'u475425', fulltext: null};
			// 'format' defaults to 'json' in request(), which this endpoint rejects
			assert.throws(
				() => validateRequest(resource, 'get'),
				'only supports format "versions"'
			);
			assert.throws(
				() => validateRequest(resource, 'post', 'json'),
				'only supports format "versions"'
			);
			assert.doesNotThrow(() => validateRequest(resource, 'get', 'versions'));
			assert.doesNotThrow(() => validateRequest(resource, 'post', 'versions'));
			// an explicit null omits the parameter, so the server applies its own default
			assert.doesNotThrow(() => validateRequest(resource, 'get', null));
			// the item-scoped endpoint ignores 'format'
			assert.doesNotThrow(
				() => validateRequest({library: 'u475425', items: 'ABCD1111', fulltext: null}, 'get')
			);
		});

		it('accepts local API-only endpoints only with the local flag', () => {
			const searchItems = {library: 'u0', searches: 'HHF7BB4C', items: null};
			assert.throws(() => validateRequest(searchItems, 'get'), 'only exists in the local API');
			assert.doesNotThrow(() => validateRequest({...searchItems, local: null}, 'get'));
			assert.throws(() => validateRequest({authorize: null}, 'post'), 'only exists in the local API');
			assert.doesNotThrow(() => validateRequest({local: null, authorize: null}, 'post'));
			// the flag is not part of the signature, so endpoints shared with the web API stay valid
			assert.doesNotThrow(() => validateRequest({library: 'u0', local: null, items: null}, 'get'));
		});

		it('accepts the full-text index status endpoint on GET only', () => {
			// library-scoped read, signature "library/fulltextIndex"
			assert.doesNotThrow(
				() => validateRequest({library: 'u475425', fulltextIndex: null}, 'get')
			);
			assert.doesNotThrow(
				() => validateRequest({library: 'g123', fulltextIndex: null}, 'get')
			);
			// it is GET-only on the server, so writes must be rejected
			assert.throws(
				() => validateRequest({library: 'u475425', fulltextIndex: null}, 'post'),
				'not supported'
			);
		});
	});
});
