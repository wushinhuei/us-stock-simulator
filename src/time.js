'use strict';

function parts(date, timeZone) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}

function zonedDate(date, timeZone) {
  const value = parts(date, timeZone);
  return `${value.year}-${value.month}-${value.day}`;
}

function zonedTime(date, timeZone) {
  const value = parts(date, timeZone);
  return `${value.hour}:${value.minute}`;
}

function weekday(date, timeZone) { return parts(date, timeZone).weekday; }
function minutes(value) { const [hours, mins] = String(value).split(':').map(Number); return hours * 60 + mins; }
function within(value, start, end) { const current = minutes(value); return current >= minutes(start) && current <= minutes(end); }

function marketDecision(date, config, closedDates = []) {
  const day = weekday(date, config.marketTimezone);
  const dateText = zonedDate(date, config.marketTimezone);
  const time = zonedTime(date, config.marketTimezone);
  if (day === 'Sat' || day === 'Sun' || closedDates.includes(dateText)) {
    return { allowed: false, reason: 'MARKET_CLOSED', marketDate: dateText, marketTime: time };
  }
  if (!within(time, config.session.open, config.session.close)) {
    return { allowed: false, reason: 'OUTSIDE_REGULAR_SESSION', marketDate: dateText, marketTime: time };
  }
  return { allowed: true, reason: 'REGULAR_SESSION', marketDate: dateText, marketTime: time };
}

module.exports = { marketDecision, minutes, parts, within, weekday, zonedDate, zonedTime };
