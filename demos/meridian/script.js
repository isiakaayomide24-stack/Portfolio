/* ==========================================================================
   Meridian — working-hours planner
   Plain JavaScript. No dependencies, no build step.

   Notes for the curious:
   - All times come from the browser's IANA time-zone database via Intl.
     Offsets are derived per instant, so daylight-saving transitions are
     handled rather than guessed.
   - The grid is anchored to local midnight in the reference city. Each
     column is one real hour, which is why a clock-change day can show a
     repeated or skipped hour label.
   - Suggested windows are evaluated every 30 minutes and require every
     selected city to be inside the working-hours range, on a weekday.
   ========================================================================== */

(function () {
  "use strict";

  /* -- Data --------------------------------------------------------------- */

  var RAW_CITIES = [
    ["Accra", "Ghana", "Africa/Accra"],
    ["Lagos", "Nigeria", "Africa/Lagos"],
    ["Abuja", "Nigeria", "Africa/Lagos"],
    ["Nairobi", "Kenya", "Africa/Nairobi"],
    ["Addis Ababa", "Ethiopia", "Africa/Addis_Ababa"],
    ["Cairo", "Egypt", "Africa/Cairo"],
    ["Casablanca", "Morocco", "Africa/Casablanca"],
    ["Johannesburg", "South Africa", "Africa/Johannesburg"],
    ["Cape Town", "South Africa", "Africa/Johannesburg"],
    ["Tunis", "Tunisia", "Africa/Tunis"],
    ["Algiers", "Algeria", "Africa/Algiers"],
    ["Dakar", "Senegal", "Africa/Dakar"],
    ["Kampala", "Uganda", "Africa/Kampala"],
    ["Kigali", "Rwanda", "Africa/Kigali"],
    ["Dar es Salaam", "Tanzania", "Africa/Dar_es_Salaam"],
    ["Luanda", "Angola", "Africa/Luanda"],
    ["Harare", "Zimbabwe", "Africa/Harare"],
    ["Maputo", "Mozambique", "Africa/Maputo"],
    ["London", "United Kingdom", "Europe/London"],
    ["Dublin", "Ireland", "Europe/Dublin"],
    ["Lisbon", "Portugal", "Europe/Lisbon"],
    ["Madrid", "Spain", "Europe/Madrid"],
    ["Barcelona", "Spain", "Europe/Madrid"],
    ["Paris", "France", "Europe/Paris"],
    ["Brussels", "Belgium", "Europe/Brussels"],
    ["Amsterdam", "Netherlands", "Europe/Amsterdam"],
    ["Berlin", "Germany", "Europe/Berlin"],
    ["Munich", "Germany", "Europe/Berlin"],
    ["Zurich", "Switzerland", "Europe/Zurich"],
    ["Vienna", "Austria", "Europe/Vienna"],
    ["Prague", "Czechia", "Europe/Prague"],
    ["Warsaw", "Poland", "Europe/Warsaw"],
    ["Budapest", "Hungary", "Europe/Budapest"],
    ["Rome", "Italy", "Europe/Rome"],
    ["Milan", "Italy", "Europe/Rome"],
    ["Athens", "Greece", "Europe/Athens"],
    ["Stockholm", "Sweden", "Europe/Stockholm"],
    ["Oslo", "Norway", "Europe/Oslo"],
    ["Copenhagen", "Denmark", "Europe/Copenhagen"],
    ["Helsinki", "Finland", "Europe/Helsinki"],
    ["Tallinn", "Estonia", "Europe/Tallinn"],
    ["Riga", "Latvia", "Europe/Riga"],
    ["Kyiv", "Ukraine", "Europe/Kyiv"],
    ["Bucharest", "Romania", "Europe/Bucharest"],
    ["Sofia", "Bulgaria", "Europe/Sofia"],
    ["Belgrade", "Serbia", "Europe/Belgrade"],
    ["Zagreb", "Croatia", "Europe/Zagreb"],
    ["Istanbul", "Türkiye", "Europe/Istanbul"],
    ["Moscow", "Russia", "Europe/Moscow"],
    ["Reykjavik", "Iceland", "Atlantic/Reykjavik"],
    ["Dubai", "United Arab Emirates", "Asia/Dubai"],
    ["Abu Dhabi", "United Arab Emirates", "Asia/Dubai"],
    ["Doha", "Qatar", "Asia/Qatar"],
    ["Riyadh", "Saudi Arabia", "Asia/Riyadh"],
    ["Kuwait City", "Kuwait", "Asia/Kuwait"],
    ["Tel Aviv", "Israel", "Asia/Jerusalem"],
    ["Beirut", "Lebanon", "Asia/Beirut"],
    ["Amman", "Jordan", "Asia/Amman"],
    ["Tehran", "Iran", "Asia/Tehran"],
    ["Baku", "Azerbaijan", "Asia/Baku"],
    ["Tbilisi", "Georgia", "Asia/Tbilisi"],
    ["Yerevan", "Armenia", "Asia/Yerevan"],
    ["Karachi", "Pakistan", "Asia/Karachi"],
    ["Lahore", "Pakistan", "Asia/Karachi"],
    ["Islamabad", "Pakistan", "Asia/Karachi"],
    ["Mumbai", "India", "Asia/Kolkata"],
    ["Delhi", "India", "Asia/Kolkata"],
    ["Bengaluru", "India", "Asia/Kolkata"],
    ["Hyderabad", "India", "Asia/Kolkata"],
    ["Chennai", "India", "Asia/Kolkata"],
    ["Kolkata", "India", "Asia/Kolkata"],
    ["Colombo", "Sri Lanka", "Asia/Colombo"],
    ["Kathmandu", "Nepal", "Asia/Kathmandu"],
    ["Dhaka", "Bangladesh", "Asia/Dhaka"],
    ["Bangkok", "Thailand", "Asia/Bangkok"],
    ["Ho Chi Minh City", "Vietnam", "Asia/Ho_Chi_Minh"],
    ["Jakarta", "Indonesia", "Asia/Jakarta"],
    ["Singapore", "Singapore", "Asia/Singapore"],
    ["Kuala Lumpur", "Malaysia", "Asia/Kuala_Lumpur"],
    ["Manila", "Philippines", "Asia/Manila"],
    ["Hong Kong", "Hong Kong", "Asia/Hong_Kong"],
    ["Shanghai", "China", "Asia/Shanghai"],
    ["Beijing", "China", "Asia/Shanghai"],
    ["Shenzhen", "China", "Asia/Shanghai"],
    ["Taipei", "Taiwan", "Asia/Taipei"],
    ["Seoul", "South Korea", "Asia/Seoul"],
    ["Tokyo", "Japan", "Asia/Tokyo"],
    ["Osaka", "Japan", "Asia/Tokyo"],
    ["Ulaanbaatar", "Mongolia", "Asia/Ulaanbaatar"],
    ["Almaty", "Kazakhstan", "Asia/Almaty"],
    ["Tashkent", "Uzbekistan", "Asia/Tashkent"],
    ["Sydney", "Australia", "Australia/Sydney"],
    ["Melbourne", "Australia", "Australia/Melbourne"],
    ["Brisbane", "Australia", "Australia/Brisbane"],
    ["Perth", "Australia", "Australia/Perth"],
    ["Adelaide", "Australia", "Australia/Adelaide"],
    ["Auckland", "New Zealand", "Pacific/Auckland"],
    ["Wellington", "New Zealand", "Pacific/Auckland"],
    ["Suva", "Fiji", "Pacific/Fiji"],
    ["Honolulu", "United States", "Pacific/Honolulu"],
    ["New York", "United States", "America/New_York"],
    ["Boston", "United States", "America/New_York"],
    ["Washington", "United States", "America/New_York"],
    ["Miami", "United States", "America/New_York"],
    ["Atlanta", "United States", "America/New_York"],
    ["Toronto", "Canada", "America/Toronto"],
    ["Montreal", "Canada", "America/Toronto"],
    ["Chicago", "United States", "America/Chicago"],
    ["Austin", "United States", "America/Chicago"],
    ["Dallas", "United States", "America/Chicago"],
    ["Houston", "United States", "America/Chicago"],
    ["Denver", "United States", "America/Denver"],
    ["Phoenix", "United States", "America/Phoenix"],
    ["Los Angeles", "United States", "America/Los_Angeles"],
    ["San Francisco", "United States", "America/Los_Angeles"],
    ["Seattle", "United States", "America/Los_Angeles"],
    ["Vancouver", "Canada", "America/Vancouver"],
    ["Anchorage", "United States", "America/Anchorage"],
    ["Mexico City", "Mexico", "America/Mexico_City"],
    ["Bogotá", "Colombia", "America/Bogota"],
    ["Lima", "Peru", "America/Lima"],
    ["Santiago", "Chile", "America/Santiago"],
    ["Buenos Aires", "Argentina", "America/Argentina/Buenos_Aires"],
    ["São Paulo", "Brazil", "America/Sao_Paulo"],
    ["Rio de Janeiro", "Brazil", "America/Sao_Paulo"],
    ["Montevideo", "Uruguay", "America/Montevideo"],
    ["Caracas", "Venezuela", "America/Caracas"],
    ["Panama City", "Panama", "America/Panama"],
    ["San José", "Costa Rica", "America/Costa_Rica"],
    ["Havana", "Cuba", "America/Havana"],
    ["Halifax", "Canada", "America/Halifax"],
    ["St. John's", "Canada", "America/St_Johns"]
  ];

  var MAX_CITIES = 8;
  var STORAGE_KEY = "meridian-plan-v1";
  var MS_MIN = 60000;
  var MS_HOUR = 3600000;
  var MS_DAY = 86400000;
  var WEEKEND = { Sat: true, Sun: true };

  // Zones shared by several cities are ambiguous from Intl alone.
  // These picks match the city most people mean by the zone name.
  var PREFERRED_FOR_ZONE = {
    "Africa/Lagos": "lagos-nigeria",
    "Africa/Nairobi": "nairobi-kenya",
    "Africa/Johannesburg": "johannesburg-south-africa",
    "Africa/Cairo": "cairo-egypt",
    "Europe/London": "london-united-kingdom",
    "Europe/Paris": "paris-france",
    "Europe/Berlin": "berlin-germany",
    "Europe/Madrid": "madrid-spain",
    "Europe/Rome": "rome-italy",
    "Europe/Amsterdam": "amsterdam-netherlands",
    "Europe/Istanbul": "istanbul-turkiye",
    "America/New_York": "new-york-united-states",
    "America/Chicago": "chicago-united-states",
    "America/Denver": "denver-united-states",
    "America/Los_Angeles": "san-francisco-united-states",
    "America/Toronto": "toronto-canada",
    "America/Sao_Paulo": "sao-paulo-brazil",
    "America/Mexico_City": "mexico-city-mexico",
    "Asia/Kolkata": "bengaluru-india",
    "Asia/Karachi": "karachi-pakistan",
    "Asia/Dubai": "dubai-united-arab-emirates",
    "Asia/Singapore": "singapore-singapore",
    "Asia/Tokyo": "tokyo-japan",
    "Asia/Shanghai": "shanghai-china",
    "Asia/Seoul": "seoul-south-korea",
    "Australia/Sydney": "sydney-australia",
    "Australia/Melbourne": "melbourne-australia",
    "Pacific/Auckland": "auckland-new-zealand"
  };

  /* -- Small helpers ------------------------------------------------------ */

  function slug(value) {
    return value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function normalize(value) {
    return value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  var CITIES = RAW_CITIES.map(function (row) {
    var city = row[0];
    var country = row[1];
    var zone = row[2];
    return {
      id: slug(city + " " + country),
      city: city,
      country: country,
      zone: zone,
      key: normalize(city + " " + country)
    };
  }).sort(function (a, b) {
    return a.city.localeCompare(b.city);
  });

  var BY_ID = new Map(CITIES.map(function (c) { return [c.id, c]; }));

  /* -- Time math ---------------------------------------------------------- */

  var formatterCache = new Map();

  function zoneFormatter(zone) {
    var f = formatterCache.get(zone);
    if (!f) {
      f = new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        weekday: "short"
      });
      formatterCache.set(zone, f);
    }
    return f;
  }

  function parts(instant, zone) {
    var found = zoneFormatter(zone).formatToParts(new Date(instant));
    var out = {};
    for (var i = 0; i < found.length; i++) {
      if (found[i].type !== "literal") out[found[i].type] = found[i].value;
    }
    var hour = Number(out.hour) % 24;
    return {
      year: Number(out.year),
      month: Number(out.month),
      day: Number(out.day),
      hour: hour,
      minute: Number(out.minute),
      second: Number(out.second),
      weekday: out.weekday,
      minutes: hour * 60 + Number(out.minute)
    };
  }

  function offsetMinutes(instant, zone) {
    var p = parts(instant, zone);
    var asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return Math.round((asUTC - Math.floor(instant / 1000) * 1000) / MS_MIN);
  }

  function offsetLabel(minutes) {
    var sign = minutes < 0 ? "\u2212" : "+";
    var abs = Math.abs(minutes);
    var hours = Math.floor(abs / 60);
    var mins = abs % 60;
    return "UTC" + sign + hours + (mins ? ":" + pad(mins) : "");
  }

  function midnight(zone, year, month, day) {
    var target = Date.UTC(year, month - 1, day, 0, 0, 0);
    var guess = target;
    for (var i = 0; i < 3; i++) {
      guess = target - offsetMinutes(guess, zone) * MS_MIN;
    }
    return guess;
  }

  function dateParts(date) {
    var bits = date.split("-").map(Number);
    return { year: bits[0], month: bits[1], day: bits[2] };
  }

  function validDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    var p = dateParts(date);
    var d = new Date(Date.UTC(p.year, p.month - 1, p.day));
    return (
      d.getUTCFullYear() === p.year &&
      d.getUTCMonth() === p.month - 1 &&
      d.getUTCDate() === p.day
    );
  }

  function shiftDate(date, days) {
    var p = dateParts(date);
    var d = new Date(Date.UTC(p.year, p.month - 1, p.day) + days * MS_DAY);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  function todayIn(zone) {
    var p = parts(Date.now(), zone);
    return p.year + "-" + pad(p.month) + "-" + pad(p.day);
  }

  function longDate(date) {
    var p = dateParts(date);
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC"
    }).format(new Date(Date.UTC(p.year, p.month - 1, p.day, 12)));
  }

  function shortDate(instant, zone) {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: zone
    }).format(new Date(instant));
  }

  /* -- State -------------------------------------------------------------- */

  var state = {
    date: "",
    base: "",
    cities: [],
    start: 9,
    end: 17,
    duration: 60
  };

  function cityById(id) {
    return BY_ID.get(id) || null;
  }

  function baseCity() {
    return cityById(state.base) || cityById(state.cities[0]) || CITIES[0];
  }

  function activeCities() {
    return state.cities.map(cityById).filter(Boolean);
  }

  function gridStart() {
    var b = baseCity();
    var p = dateParts(state.date);
    return midnight(b.zone, p.year, p.month, p.day);
  }

  function orderedCities() {
    var instant = gridStart() + 12 * MS_HOUR;
    return activeCities().slice().sort(function (a, b) {
      return offsetMinutes(instant, a.zone) - offsetMinutes(instant, b.zone) || a.city.localeCompare(b.city);
    });
  }

  function detectBase() {
    var zone = "";
    try {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch (err) {
      zone = "";
    }
    var preferred = PREFERRED_FOR_ZONE[zone] ? cityById(PREFERRED_FOR_ZONE[zone]) : null;
    return (
      preferred ||
      CITIES.find(function (c) { return c.zone === zone; }) ||
      cityById("lagos-nigeria") ||
      CITIES[0]
    );
  }

  function defaultState() {
    var base = detectBase();
    var wanted = [base.id, "london-united-kingdom", "new-york-united-states", "lagos-nigeria"];
    var ids = [];
    wanted.forEach(function (id) {
      if (BY_ID.has(id) && ids.indexOf(id) === -1 && ids.length < 3) ids.push(id);
    });
    return {
      date: todayIn(base.zone),
      base: base.id,
      cities: ids,
      start: 9,
      end: 17,
      duration: 60
    };
  }

  function sanitize(candidate, fallback) {
    var out = {
      date: fallback.date,
      base: fallback.base,
      cities: fallback.cities.slice(),
      start: fallback.start,
      end: fallback.end,
      duration: fallback.duration
    };
    if (!candidate || typeof candidate !== "object") return out;

    if (typeof candidate.date === "string" && validDate(candidate.date)) {
      out.date = candidate.date;
    }

    if (Array.isArray(candidate.cities)) {
      var ids = [];
      candidate.cities.forEach(function (id) {
        if (typeof id === "string" && BY_ID.has(id) && ids.indexOf(id) === -1 && ids.length < MAX_CITIES) {
          ids.push(id);
        }
      });
      if (ids.length) out.cities = ids;
    }

    if (typeof candidate.base === "string" && out.cities.indexOf(candidate.base) !== -1) {
      out.base = candidate.base;
    } else {
      out.base = out.cities[0];
    }

    var start = Number(candidate.start);
    var end = Number(candidate.end);
    if (Number.isInteger(start) && start >= 0 && start <= 22) out.start = start;
    if (Number.isInteger(end) && end > out.start && end <= 23) out.end = end;
    if (out.end <= out.start) out.end = Math.min(23, out.start + 1);

    var duration = Number(candidate.duration);
    if (duration === 30 || duration === 60 || duration === 90) out.duration = duration;

    return out;
  }

  function loadState() {
    var fallback = defaultState();
    var loaded = null;
    var params = new URLSearchParams(window.location.search);

    if (params.has("d") || params.has("c") || params.has("b")) {
      loaded = {
        date: params.get("d") || "",
        base: params.get("b") || "",
        cities: (params.get("c") || "").split(",").filter(Boolean),
        start: Number(params.get("s")),
        end: Number(params.get("e")),
        duration: Number(params.get("m"))
      };
    } else {
      try {
        var raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) loaded = JSON.parse(raw);
      } catch (err) {
        loaded = null;
      }
    }

    Object.assign(state, sanitize(loaded, fallback));
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      /* storage may be unavailable; the URL still carries the plan */
    }
    var params = new URLSearchParams();
    params.set("d", state.date);
    params.set("b", state.base);
    params.set("c", state.cities.join(","));
    params.set("s", String(state.start));
    params.set("e", String(state.end));
    params.set("m", String(state.duration));
    try {
      window.history.replaceState(null, "", window.location.pathname + "?" + params.toString() + window.location.hash);
    } catch (err) {
      /* file:// and some embedded contexts disallow history changes */
    }
  }

  /* -- DOM ---------------------------------------------------------------- */

  var el = {
    grid: $("#grid"),
    gridHead: $("#gridHead"),
    gridBody: $("#gridBody"),
    gridWrap: $("#gridWrap"),
    readout: $("#readout"),
    boardMeta: $("#boardMeta"),
    dstNote: $("#dstNote"),
    cityList: $("#cityList"),
    cityCount: $("#cityCount"),
    citySearch: $("#citySearch"),
    cityOptions: $("#cityOptions"),
    addWrap: $("#addWrap"),
    windowList: $("#windowList"),
    windowCount: $("#windowCount"),
    windowNote: $("#windowNote"),
    copyPlan: $("#copyPlan"),
    shareBtn: $("#shareBtn"),
    dateInput: $("#dateInput"),
    prevDay: $("#prevDay"),
    nextDay: $("#nextDay"),
    todayBtn: $("#todayBtn"),
    baseSelect: $("#baseSelect"),
    startSelect: $("#startSelect"),
    endSelect: $("#endSelect"),
    clockZone: $("#clockZone"),
    clockTime: $("#clockTime"),
    clockDate: $("#clockDate"),
    toast: $("#toast"),
    year: $("#year")
  };

  var durationButtons = Array.prototype.slice.call(document.querySelectorAll("[data-duration]"));
  var readoutDefault = "Hover any cell to read its local time.";
  var toastTimer = null;
  var lastClockMinute = -1;

  /* -- Rendering ---------------------------------------------------------- */

  function renderBaseSelect() {
    var cities = orderedCities();
    el.baseSelect.innerHTML = cities.map(function (c) {
      var off = offsetMinutes(gridStart() + 12 * MS_HOUR, c.zone);
      return '<option value="' + c.id + '">' + esc(c.city) + " \u00b7 " + offsetLabel(off) + "</option>";
    }).join("");
    el.baseSelect.value = state.base;
    if (!el.baseSelect.value && cities.length) {
      state.base = cities[0].id;
      el.baseSelect.value = state.base;
    }
  }

  function renderCityList() {
    var cities = orderedCities();
    var instant = gridStart() + 12 * MS_HOUR;
    var onlyOne = cities.length <= 1;

    el.cityCount.textContent = cities.length + " / " + MAX_CITIES;
    el.cityList.innerHTML = cities.map(function (c) {
      var off = offsetMinutes(instant, c.zone);
      var isBase = c.id === state.base;
      return (
        '<li class="city-item">' +
          '<span class="ci-main">' +
            '<span class="ci-name">' + esc(c.city) + (isBase ? '<span class="ci-base">base</span>' : "") + "</span>" +
            '<span class="ci-meta">' + esc(c.country) + " \u00b7 " + offsetLabel(off) + "</span>" +
          "</span>" +
          '<button class="ci-remove" type="button" data-remove="' + c.id + '" aria-label="Remove ' + esc(c.city) + '"' + (onlyOne ? " disabled" : "") + ">\u00d7</button>" +
        "</li>"
      );
    }).join("");
  }

  function renderGrid() {
    var base = baseCity();
    var start = gridStart();
    var cities = orderedCities();
    var instants = [];
    var i;
    for (i = 0; i < 24; i++) instants.push(start + i * MS_HOUR);

    var nowIndex = -1;
    if (state.date === todayIn(base.zone)) {
      var diff = Date.now() - start;
      if (diff >= 0 && diff < 24 * MS_HOUR) nowIndex = Math.floor(diff / MS_HOUR);
    }

    var head = '<tr><th class="corner" scope="col">City</th>';
    for (i = 0; i < 24; i++) {
      var hp = parts(instants[i], base.zone);
      var cls = "hour" + (hp.hour % 3 === 0 ? " is-major" : "") + (i === nowIndex ? " is-now" : "");
      head +=
        '<th class="' + cls + '" scope="col" data-col="' + i + '" title="' +
        pad(hp.hour) + ":00 in " + esc(base.city) + '">' + pad(hp.hour) + "</th>";
    }
    head += "</tr>";
    el.gridHead.innerHTML = head;

    var body = "";
    cities.forEach(function (c) {
      var off = offsetMinutes(start + 12 * MS_HOUR, c.zone);
      var isBase = c.id === state.base;
      body += "<tr>";
      body +=
        "<th scope=\"row\"><div class=\"row-wrap\">" +
          '<span class="row-name">' + esc(c.city) + (isBase ? '<span class="row-base">base</span>' : "") + "</span>" +
          '<span class="row-meta"><span class="meta-country">' + esc(c.country) + " \u00b7 </span>" + offsetLabel(off) + "</span>" +
          '<button class="row-remove" type="button" data-remove="' + c.id + '" aria-label="Remove ' + esc(c.city) + '">\u00d7</button>' +
        "</div></th>";

      for (var k = 0; k < 24; k++) {
        var p = parts(instants[k], c.zone);
        var weekend = !!WEEKEND[p.weekday];
        var inWork = !weekend && p.minutes >= state.start * 60 && p.minutes < state.end * 60;
        var awake = p.hour >= 7 && p.hour < 22;
        var cls2 = "cell";
        if (weekend) cls2 += " is-weekend";
        else if (inWork) cls2 += " is-work";
        else if (awake) cls2 += " is-awake";
        else cls2 += " is-night";
        if (k === nowIndex) cls2 += " is-now";

        body +=
          '<td class="' + cls2 + '" data-col="' + k + '" data-zone="' + c.zone + '" data-city="' + esc(c.city) +
          '" data-instant="' + instants[k] + '"></td>';
      }
      body += "</tr>";
    });
    el.gridBody.innerHTML = body;

    el.readout.textContent = readoutDefault;
    el.boardMeta.textContent =
      longDate(state.date) + " \u00b7 " + base.city + " time (" +
      offsetLabel(offsetMinutes(start + 12 * MS_HOUR, base.zone)) + ")";

    var shift = cities.some(function (c) {
      return offsetMinutes(start, c.zone) !== offsetMinutes(start + 24 * MS_HOUR, c.zone);
    });
    el.dstNote.textContent = shift ? "A daylight-saving clock change falls inside this day." : "";
  }

  function computeWindows() {
    var base = baseCity();
    var start = gridStart();
    var endLimit = start + 24 * MS_HOUR;
    var duration = state.duration * MS_MIN;
    var cities = orderedCities();
    var workStart = state.start * 60;
    var workEnd = state.end * 60;
    var slots = [];

    for (var t = start; t + duration <= endLimit; t += 30 * MS_MIN) {
      var count = 0;
      var comfort = 0;
      for (var i = 0; i < cities.length; i++) {
        var c = cities[i];
        var a = parts(t, c.zone);
        var b = parts(t + duration, c.zone);
        var sameDay = a.year === b.year && a.month === b.month && a.day === b.day;
        var weekday = !WEEKEND[a.weekday];
        var fits =
          sameDay && weekday &&
          a.minutes >= workStart && a.minutes < workEnd &&
          b.minutes > a.minutes && b.minutes <= workEnd;
        if (fits) {
          count++;
          comfort += Math.abs(a.minutes + duration / MS_MIN / 2 - 13 * 60);
        }
      }
      slots.push({ t: t, count: count, comfort: comfort });
    }

    var best = 0;
    slots.forEach(function (s) { if (s.count > best) best = s.count; });

    var pool = slots
      .filter(function (s) { return s.count === best && best > 0; })
      .sort(function (x, y) { return x.comfort - y.comfort || x.t - y.t; });

    var picked = [];
    for (var j = 0; j < pool.length; j++) {
      var slot = pool[j];
      var clear = picked.every(function (p) { return Math.abs(p.t - slot.t) >= duration; });
      if (clear) picked.push(slot);
      if (picked.length === 3) break;
    }
    picked.sort(function (x, y) { return x.t - y.t; });

    return { picked: picked, best: best, total: cities.length, cities: cities, base: base };
  }

  function renderWindows() {
    var result = computeWindows();
    var cities = result.cities;
    var base = result.base;
    var duration = state.duration * MS_MIN;

    if (cities.length < 2) {
      el.windowList.innerHTML = "";
      el.windowCount.textContent = "\u2014";
      el.windowNote.textContent = "Add one more city to compare working hours.";
      return;
    }

    if (!result.picked.length) {
      el.windowList.innerHTML = "";
      el.windowCount.textContent = "\u2014";
      el.windowNote.textContent = "No shared working window on this day. Try a shorter meeting or wider hours.";
      return;
    }

    el.windowCount.textContent = String(result.picked.length);
    el.windowList.innerHTML = result.picked.map(function (slot) {
      var a = parts(slot.t, base.zone);
      var b = parts(slot.t + duration, base.zone);
      var coverage =
        slot.count === result.total
          ? "All " + result.total + " in working hours"
          : slot.count + " of " + result.total + " in working hours";
      var cityTimes = cities.map(function (c) {
        var p = parts(slot.t, c.zone);
        return esc(c.city) + " " + pad(p.hour) + ":" + pad(p.minute);
      }).join(" \u00b7 ");

      return (
        "<li>" +
          '<button class="window" type="button" data-start="' + slot.t + '">' +
            '<span class="w-time">' + pad(a.hour) + ":" + pad(a.minute) + "\u2013" + pad(b.hour) + ":" + pad(b.minute) + "</span>" +
            '<span class="w-meta">' + esc(base.city) + " time \u00b7 " + coverage + "</span>" +
            '<span class="w-cities">' + cityTimes + "</span>" +
          "</button>" +
        "</li>"
      );
    }).join("");

    el.windowNote.textContent =
      result.best === result.total
        ? "Every city is inside working hours for these windows. Click one to locate it in the grid."
        : "No single hour fits all " + result.total + " cities. These cover the most. Click one to locate it.";
  }

  function syncControls() {
    el.dateInput.value = state.date;
    el.startSelect.value = String(state.start);
    el.endSelect.value = String(state.end);
    durationButtons.forEach(function (button) {
      button.classList.toggle("is-active", Number(button.dataset.duration) === state.duration);
    });
  }

  function renderAll() {
    renderBaseSelect();
    renderCityList();
    renderGrid();
    renderWindows();
    syncControls();
    updateClock();
  }

  function updateClock() {
    var base = baseCity();
    var now = Date.now();
    var p = parts(now, base.zone);
    el.clockZone.textContent = base.city + " \u00b7 " + offsetLabel(offsetMinutes(now, base.zone));
    el.clockTime.textContent = pad(p.hour) + ":" + pad(p.minute) + ":" + pad(p.second);
    el.clockDate.textContent = shortDate(now, base.zone);

    if (p.minute !== lastClockMinute) {
      lastClockMinute = p.minute;
      refreshNowMarker();
    }
  }

  function refreshNowMarker() {
    var base = baseCity();
    var index = -1;
    if (state.date === todayIn(base.zone)) {
      var diff = Date.now() - gridStart();
      if (diff >= 0 && diff < 24 * MS_HOUR) index = Math.floor(diff / MS_HOUR);
    }
    var marked = el.grid.querySelectorAll(".is-now");
    for (var i = 0; i < marked.length; i++) marked[i].classList.remove("is-now");
    if (index >= 0) {
      var cells = el.grid.querySelectorAll('[data-col="' + index + '"]');
      for (var j = 0; j < cells.length; j++) cells[j].classList.add("is-now");
    }
  }

  /* -- Readout ------------------------------------------------------------ */

  function showReadout(cell) {
    var instant = Number(cell.dataset.instant);
    var zone = cell.dataset.zone;
    var city = cell.dataset.city;
    var p = parts(instant, zone);
    var weekend = !!WEEKEND[p.weekday];
    var inWork = !weekend && p.minutes >= state.start * 60 && p.minutes < state.end * 60;
    var tag = weekend ? "Weekend" : inWork ? "Working hours" : "Off hours";

    el.readout.innerHTML =
      "<strong>" + esc(city) + "</strong>" +
      '<span class="r-time">' + shortDate(instant, zone) + " \u00b7 " + pad(p.hour) + ":" + pad(p.minute) + "</span>" +
      "<span>" + offsetLabel(offsetMinutes(instant, zone)) + "</span>" +
      '<span class="r-tag' + (inWork ? "" : " is-off") + '">' + tag + "</span>";
  }

  /* -- Toast and clipboard ------------------------------------------------ */

  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.toast.classList.remove("is-visible");
    }, 2400);
  }

  function copyText(text, successMessage) {
    function done() {
      toast(successMessage || "Copied to clipboard");
    }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (err) {
        ok = false;
      }
      area.remove();
      toast(ok ? successMessage || "Copied to clipboard" : "Copy failed. Select the address bar instead.");
    }

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  /* -- City management ---------------------------------------------------- */

  var matches = [];
  var activeIndex = -1;

  function cityScore(city, query) {
    if (!query) return 0;
    var name = normalize(city.city);
    if (name === query) return 0;
    if (name.indexOf(query) === 0) return 1;
    if (name.indexOf(query) !== -1) return 2;
    var country = normalize(city.country);
    if (country.indexOf(query) === 0) return 3;
    if (country.indexOf(query) !== -1) return 4;
    if (city.key.indexOf(query) !== -1) return 5;
    return 99;
  }

  function updateOptions() {
    var query = normalize(el.citySearch.value.trim());
    var selected = new Set(state.cities);
    matches = CITIES
      .filter(function (c) {
        return !selected.has(c.id) && (!query || c.key.indexOf(query) !== -1);
      })
      .map(function (c) {
        return { city: c, score: cityScore(c, query) };
      })
      .sort(function (a, b) {
        return a.score - b.score || a.city.city.localeCompare(b.city.city);
      })
      .slice(0, 9)
      .map(function (entry) { return entry.city; });

    activeIndex = matches.length ? 0 : -1;
    var instant = gridStart() + 12 * MS_HOUR;

    if (!matches.length) {
      el.cityOptions.innerHTML = '<li class="option-empty">No city matches that search.</li>';
    } else {
      el.cityOptions.innerHTML = matches.map(function (c, index) {
        var off = offsetMinutes(instant, c.zone);
        return (
          '<li class="option" role="option" id="city-opt-' + index + '" data-id="' + c.id +
          '" aria-selected="' + (index === activeIndex) + '">' +
            "<span>" +
              '<span class="o-city">' + esc(c.city) + "</span>" +
              '<span class="o-meta">' + esc(c.country) + "</span>" +
            "</span>" +
            '<span class="o-offset">' + offsetLabel(off) + "</span>" +
          "</li>"
        );
      }).join("");
    }

    if (activeIndex >= 0) {
      el.citySearch.setAttribute("aria-activedescendant", "city-opt-" + activeIndex);
    } else {
      el.citySearch.removeAttribute("aria-activedescendant");
    }
  }

  function openOptions() {
    updateOptions();
    el.cityOptions.hidden = false;
    el.citySearch.setAttribute("aria-expanded", "true");
  }

  function closeOptions() {
    el.cityOptions.hidden = true;
    el.citySearch.setAttribute("aria-expanded", "false");
    el.citySearch.removeAttribute("aria-activedescendant");
    activeIndex = -1;
  }

  function setActive(index) {
    if (!matches.length) return;
    activeIndex = (index + matches.length) % matches.length;
    var options = el.cityOptions.querySelectorAll(".option");
    for (var i = 0; i < options.length; i++) {
      options[i].setAttribute("aria-selected", String(i === activeIndex));
    }
    el.citySearch.setAttribute("aria-activedescendant", "city-opt-" + activeIndex);
    var active = options[activeIndex];
    if (active && active.scrollIntoView) {
      active.scrollIntoView({ block: "nearest" });
    }
  }

  function addCity(id) {
    var city = cityById(id);
    if (!city) return;
    if (state.cities.indexOf(id) !== -1) {
      toast(city.city + " is already in the plan.");
      return;
    }
    if (state.cities.length >= MAX_CITIES) {
      toast("Up to " + MAX_CITIES + " cities can be compared at once.");
      return;
    }
    state.cities.push(id);
    if (!cityById(state.base)) state.base = id;
    el.citySearch.value = "";
    closeOptions();
    renderAll();
    persist();
    toast(city.city + " added.");
  }

  function removeCity(id) {
    if (state.cities.length <= 1) {
      toast("Keep at least one city in the plan.");
      return;
    }
    var city = cityById(id);
    state.cities = state.cities.filter(function (x) { return x !== id; });
    if (state.base === id) state.base = state.cities[0];
    renderAll();
    persist();
    if (city) toast(city.city + " removed.");
  }

  /* -- Windows and sharing ------------------------------------------------ */

  function flashWindow(start, duration) {
    var cells = el.grid.querySelectorAll("td.cell");
    var lit = [];
    for (var i = 0; i < cells.length; i++) {
      var ts = Number(cells[i].dataset.instant);
      if (ts < start + duration && ts + MS_HOUR > start) {
        cells[i].classList.add("is-flash");
        lit.push(cells[i]);
      }
    }
    if (lit.length) {
      var first = lit[0];
      var wrapRect = el.gridWrap.getBoundingClientRect();
      var cellRect = first.getBoundingClientRect();
      var target = el.gridWrap.scrollLeft + (cellRect.left - wrapRect.left) - el.gridWrap.clientWidth / 2 + cellRect.width / 2;
      el.gridWrap.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
    }
    window.setTimeout(function () {
      lit.forEach(function (cell) { cell.classList.remove("is-flash"); });
    }, 1750);
  }

  function copyPlan() {
    var result = computeWindows();
    if (!result.picked.length) {
      toast("There is no window to copy on this day.");
      return;
    }
    var slot = result.picked[0];
    var duration = state.duration * MS_MIN;
    var base = result.base;
    var a = parts(slot.t, base.zone);
    var b = parts(slot.t + duration, base.zone);
    var lines = [
      "Meridian \u2014 " + longDate(state.date),
      pad(a.hour) + ":" + pad(a.minute) + "\u2013" + pad(b.hour) + ":" + pad(b.minute) + " " + base.city + " time",
      ""
    ];

    result.cities.forEach(function (c) {
      var start = parts(slot.t, c.zone);
      var end = parts(slot.t + duration, c.zone);
      lines.push(
        c.city + ": " + pad(start.hour) + ":" + pad(start.minute) + "\u2013" +
        pad(end.hour) + ":" + pad(end.minute) + " (" + offsetLabel(offsetMinutes(slot.t, c.zone)) + ")"
      );
    });

    lines.push("", window.location.href);
    copyText(lines.join("\n"), "Plan copied.");
  }

  /* -- Events ------------------------------------------------------------- */

  el.dateInput.addEventListener("change", function () {
    if (!validDate(el.dateInput.value)) {
      el.dateInput.value = state.date;
      return;
    }
    state.date = el.dateInput.value;
    renderAll();
    persist();
  });

  el.prevDay.addEventListener("click", function () {
    state.date = shiftDate(state.date, -1);
    renderAll();
    persist();
  });

  el.nextDay.addEventListener("click", function () {
    state.date = shiftDate(state.date, 1);
    renderAll();
    persist();
  });

  el.todayBtn.addEventListener("click", function () {
    state.date = todayIn(baseCity().zone);
    renderAll();
    persist();
  });

  el.baseSelect.addEventListener("change", function () {
    state.base = el.baseSelect.value;
    renderAll();
    persist();
  });

  el.startSelect.addEventListener("change", function () {
    state.start = Number(el.startSelect.value);
    if (state.end <= state.start) state.end = Math.min(23, state.start + 1);
    renderAll();
    persist();
  });

  el.endSelect.addEventListener("change", function () {
    state.end = Number(el.endSelect.value);
    if (state.end <= state.start) state.end = Math.min(23, state.start + 1);
    renderAll();
    persist();
  });

  durationButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      state.duration = Number(button.dataset.duration);
      renderAll();
      persist();
    });
  });

  el.shareBtn.addEventListener("click", function () {
    persist();
    copyText(window.location.href, "Link copied. It carries the whole plan.");
  });

  el.cityList.addEventListener("click", function (event) {
    var button = event.target.closest("[data-remove]");
    if (button) removeCity(button.dataset.remove);
  });

  el.gridBody.addEventListener("click", function (event) {
    var button = event.target.closest("[data-remove]");
    if (button) {
      removeCity(button.dataset.remove);
    }
  });

  el.grid.addEventListener("pointerover", function (event) {
    var cell = event.target.closest("td.cell");
    if (cell) showReadout(cell);
  });

  el.grid.addEventListener("pointerdown", function (event) {
    var cell = event.target.closest("td.cell");
    if (cell) showReadout(cell);
  });

  el.windowList.addEventListener("click", function (event) {
    var button = event.target.closest(".window");
    if (!button) return;
    flashWindow(Number(button.dataset.start), state.duration * MS_MIN);
  });

  el.copyPlan.addEventListener("click", copyPlan);

  el.citySearch.addEventListener("focus", openOptions);
  el.citySearch.addEventListener("input", function () {
    if (el.cityOptions.hidden) {
      el.cityOptions.hidden = false;
      el.citySearch.setAttribute("aria-expanded", "true");
    }
    updateOptions();
  });

  el.citySearch.addEventListener("keydown", function (event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (el.cityOptions.hidden) openOptions();
      else setActive(activeIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(activeIndex - 1);
    } else if (event.key === "Enter") {
      if (!el.cityOptions.hidden && activeIndex >= 0 && matches[activeIndex]) {
        event.preventDefault();
        addCity(matches[activeIndex].id);
      }
    } else if (event.key === "Escape") {
      closeOptions();
      el.citySearch.blur();
    }
  });

  el.cityOptions.addEventListener("pointerdown", function (event) {
    var option = event.target.closest(".option");
    if (!option) return;
    event.preventDefault();
    addCity(option.dataset.id);
  });

  document.addEventListener("pointerdown", function (event) {
    if (!el.addWrap.contains(event.target)) closeOptions();
  });

  /* -- Boot --------------------------------------------------------------- */

  function buildHourSelects() {
    for (var h = 0; h <= 22; h++) {
      el.startSelect.add(new Option(pad(h) + ":00", String(h)));
    }
    for (var e = 1; e <= 23; e++) {
      el.endSelect.add(new Option(pad(e) + ":00", String(e)));
    }
  }

  function init() {
    buildHourSelects();
    loadState();
    el.year.textContent = String(new Date().getFullYear());
    renderAll();
    persist();
    window.setInterval(updateClock, 1000);
  }

  init();
})();
