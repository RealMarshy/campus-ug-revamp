'use strict';

// Shared Moodle 4.5 monthly calendar payload builder for synthetic test fixtures.
// Produces a structurally complete response conforming to month_exporter.php,
// week_exporter.php, date_exporter.php, and week_day_exporter.php / day_exporter.php.
function buildMoodleMonth(year, month, eventsOrByDay = [], opts = {}) {
  const startWday = opts.startWday ?? 0;
  const tzOffsetSec = opts.tzOffsetSec ?? -5 * 3600; // Default UTC-05 (Ecuador continental)
  const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstGregWday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const ydayOf = d => Math.floor((Date.UTC(year, month - 1, d) - Date.UTC(year, 0, 1)) / 86400000);
  const midnightTs = d => Math.floor(Date.UTC(year, month - 1, d, 0, 0, 0) / 1000) - tzOffsetSec;
  const isArray = Array.isArray(eventsOrByDay);
  const defaultDay = opts.defaultDay ?? 1;
  const weeks = [];
  let mday = 1;
  let pre = (firstGregWday - startWday + 7) % 7;
  while (mday <= totalDays) {
    const count = Math.min(7 - pre, totalDays - mday + 1);
    const post = 7 - pre - count;
    weeks.push({
      prepadding: Array.from({ length: pre }, (_, i) => i),
      days: Array.from({ length: count }, (_, i) => {
        const dNum = mday + i;
        const evs = isArray ? (dNum === defaultDay ? eventsOrByDay : []) : (eventsOrByDay[dNum] ?? []);
        return {
          mday: dNum,
          wday: (firstGregWday + dNum - 1) % 7,
          year,
          yday: ydayOf(dNum),
          hours: 0, minutes: 0, seconds: 0, timestamp: midnightTs(dNum),
          hasevents: evs.length > 0,
          events: evs
        };
      }),
      postpadding: Array.from({ length: post }, (_, i) => i)
    });
    mday += count;
    pre = 0;
  }
  const data = {
    courseid: opts.courseid !== undefined ? opts.courseid : 1,
    view: opts.view !== undefined ? opts.view : 'month',
    initialeventsloaded: opts.initialeventsloaded !== undefined ? opts.initialeventsloaded : true,
    date: {
      year,
      mon: month,
      mday: 1,
      wday: firstGregWday,
      yday: ydayOf(1),
      hours: 0, minutes: 0, seconds: 0, timestamp: midnightTs(1)
    },
    daynames: Array.from({ length: 7 }, (_, i) => ({ dayno: (startWday + i) % 7 })),
    weeks
  };
  if (opts.categoryid !== undefined) data.categoryid = opts.categoryid;
  else if (opts.omitCategoryId !== true) data.categoryid = 0;
  return data;
}

module.exports = { buildMoodleMonth };
