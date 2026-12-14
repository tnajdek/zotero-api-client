import { describe, it } from 'node:test';
import {assert} from 'chai';
import { parseDelaySeconds, parseRetryAfter } from '../src/headers.js';

describe('Header parsing', () => {
	describe('parseDelaySeconds', () => {
		it('should parse whole and fractional seconds', () => {
			assert.strictEqual(parseDelaySeconds('120'), 120);
			assert.strictEqual(parseDelaySeconds(' 5 '), 5);
			assert.strictEqual(parseDelaySeconds('3.3333333333333'), 3.3333333333333);
			assert.strictEqual(parseDelaySeconds('0'), 0);
		});

		it('should return null for a missing, empty, negative or non-numeric value', () => {
			for (const value of [null, undefined, '', '  ', '-5', 'Infinity', 'soon', 'Wed, 21 Oct 2015 07:28:00 GMT']) {
				assert.isNull(parseDelaySeconds(value), `${value}`);
			}
		});

		it('should return null for numbers not written as plain decimal seconds', () => {
			for (const value of ['+5', '0x10', '1e3', '.5', '5.', '5, 5', '9'.repeat(400)]) {
				assert.isNull(parseDelaySeconds(value), value);
			}
		});
	});

	describe('parseRetryAfter', () => {
		it('should parse delay seconds', () => {
			assert.strictEqual(parseRetryAfter('30'), 30);
			assert.strictEqual(parseRetryAfter('0.5'), 0.5);
		});

		it('should convert an HTTP-date to seconds from now', () => {
			const inOneMinute = new Date(Date.now() + 60000).toUTCString();
			assert.closeTo(parseRetryAfter(inOneMinute), 60, 1);
		});

		it('should treat an HTTP-date in the past as no delay', () => {
			assert.strictEqual(parseRetryAfter('Wed, 21 Oct 2015 07:28:00 GMT'), 0);
		});

		it('should return null for a missing, empty, negative or invalid value', () => {
			for (const value of [null, undefined, '', '-5', 'Infinity', 'soon']) {
				assert.isNull(parseRetryAfter(value), `${value}`);
			}
		});

		it('should return null for duplicate headers combined by fetch', () => {
			for (const value of ['5, 5', '1, 2']) {
				assert.isNull(parseRetryAfter(value), value);
			}
		});

		it('should return null for a date that is not an IMF-fixdate', () => {
			for (const value of [
				'May 5',
				'2027-01-01T00:00:00Z',
				'Invalid Date',
				'Sun, 31 Feb 2027 08:49:37 GMT',
				'Sunday, 06-Nov-94 08:49:37 GMT',
				'Sun Nov  6 08:49:37 1994',
			]) {
				assert.isNull(parseRetryAfter(value), value);
			}
		});
	});
});
