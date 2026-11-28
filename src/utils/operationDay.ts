import moment from 'moment';

// The day a delivery or a debt payment is recorded on (owner 2026-11-28): today by default, an
// admin may pick an earlier day. Today is sent as this moment; an earlier day as its noon, so the
// day stays the same in every time zone.
export const todayDay = () => moment().format('YYYY-MM-DD');

export const operationMoment = (day: string) => (
  !day || moment(day).isSame(moment(), 'day') ? new Date().toISOString() : new Date(`${day}T12:00:00`).toISOString()
);

export const isEarlierDay = (day: string) => !!day && moment(day).isBefore(moment(), 'day');
