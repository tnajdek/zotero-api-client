const delaySecondsPattern = /^\d+(\.\d+)?$/;

export const parseDelaySeconds = value => {
	const seconds = delaySecondsPattern.test(value?.trim() ?? '') ? Number(value) : NaN;
	return Number.isFinite(seconds) ? seconds : null;
};

// toUTCString() formats dates as IMF-fixdate, so the round trip rejects any other format. The
// obsolete RFC 850 and asctime HTTP-date formats are not supported
const parseImfFixdate = value => {
	const date = Date.parse(value);
	return !Number.isNaN(date) && new Date(date).toUTCString() === value ? date : null;
};

export const parseRetryAfter = value => {
	const date = parseImfFixdate(value?.trim());
	return date === null ? parseDelaySeconds(value) : Math.max(0, (date - Date.now()) / 1000);
};
