(function () {
  "use strict";

  var COLS = 26;
  var ROWS = 60;
  var STORAGE_KEY = "abacus-sheet-v1";
  var UNDO_LIMIT = 80;

  function SheetError(code, detail) {
    this.code = code;
    this.detail = detail || "";
  }

  function err(code, detail) { return new SheetError(code, detail); }
  function isError(v) { return v instanceof SheetError; }

  function colName(c) { return String.fromCharCode(65 + c); }
  function keyOf(c, r) { return colName(c) + r; }

  function parseKey(key) {
    var m = /^([A-Za-z])(\d{1,3})$/.exec(key);
    if (!m) return null;
    var col = m[1].toUpperCase().charCodeAt(0) - 65;
    var row = parseInt(m[2], 10);
    if (col < 0 || col >= COLS || row < 1 || row > ROWS) return null;
    return { col: col, row: row };
  }

  function inGrid(key) { return !!parseKey(key); }

  function literalValue(raw) {
    var t = String(raw).trim();
    if (t === "") return "";
    if (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)) return Number(t);
    if (/^true$/i.test(t)) return true;
    if (/^false$/i.test(t)) return false;
    return String(raw);
  }

  function tokenize(src) {
    var out = [];
    var i = 0;
    var n = src.length;

    function push(type, value) { out.push({ type: type, value: value }); }

    while (i < n) {
      var ch = src.charAt(i);
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }

      if (ch === '"') {
        var j = i + 1;
        var text = "";
        while (j < n) {
          if (src.charAt(j) === '"') {
            if (src.charAt(j + 1) === '"') { text += '"'; j += 2; continue; }
            break;
          }
          text += src.charAt(j);
          j++;
        }
        if (j >= n) throw err("#ERROR!", "Unclosed text string");
        push("str", text);
        i = j + 1;
        continue;
      }

      if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src.charAt(i + 1)))) {
        var nm = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
        push("num", Number(nm[0]));
        i += nm[0].length;
        continue;
      }

      if (ch === "$") {
        var rm = /^\$?([A-Za-z]{1,2})\$?(\d{1,3})/.exec(src.slice(i));
        if (!rm) throw err("#ERROR!", "Unexpected $");
        if (/[A-Za-z0-9_]/.test(src.charAt(i + rm[0].length))) throw err("#ERROR!", "Bad reference");
        push("ref", rm[1].toUpperCase() + parseInt(rm[2], 10));
        i += rm[0].length;
        continue;
      }

      if (/[A-Za-z_]/.test(ch)) {
        var wm = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i));
        var word = wm[0];
        var end = i + word.length;
        var k = end;
        while (k < n && /\s/.test(src.charAt(k))) k++;
        i = end;

        if (src.charAt(k) === "(") { push("ident", word.toUpperCase()); continue; }

        var refm = /^([A-Za-z]{1,2})(\d{1,3})$/.exec(word);
        if (refm) { push("ref", refm[1].toUpperCase() + parseInt(refm[2], 10)); continue; }

        var up = word.toUpperCase();
        if (up === "TRUE" || up === "FALSE") { push("bool", up === "TRUE"); continue; }
        push("ident", up);
        continue;
      }

      var pair = src.substr(i, 2);
      if (pair === "<=" || pair === ">=" || pair === "<>") { push("op", pair); i += 2; continue; }
      if ("+-*/^&%=<>".indexOf(ch) !== -1) { push("op", ch); i++; continue; }
      if ("(),:".indexOf(ch) !== -1) { push("punc", ch); i++; continue; }

      throw err("#ERROR!", "Unexpected character " + ch);
    }

    return out;
  }

  function parseFormula(src) {
    var tokens = tokenize(src);
    if (!tokens.length) throw err("#ERROR!", "Empty formula");
    var p = { tokens: tokens, i: 0 };
    var node = pComparison(p);
    if (p.i < tokens.length) throw err("#ERROR!", "Unexpected " + tokens[p.i].value);
    return node;
  }

  function peek(p) { return p.tokens[p.i]; }
  function next(p) { return p.tokens[p.i++]; }

  function isOp(p, values) {
    var t = peek(p);
    return !!t && t.type === "op" && values.indexOf(t.value) !== -1;
  }

  function isPunc(p, value) {
    var t = peek(p);
    return !!t && t.type === "punc" && t.value === value;
  }

  function pComparison(p) {
    var left = pConcat(p);
    while (isOp(p, ["=", "<>", "<", ">", "<=", ">="])) {
      var op = next(p).value;
      left = { type: "bin", op: op, left: left, right: pConcat(p) };
    }
    return left;
  }

  function pConcat(p) {
    var left = pAdditive(p);
    while (isOp(p, ["&"])) {
      next(p);
      left = { type: "bin", op: "&", left: left, right: pAdditive(p) };
    }
    return left;
  }

  function pAdditive(p) {
    var left = pMultiplicative(p);
    while (isOp(p, ["+", "-"])) {
      var op = next(p).value;
      left = { type: "bin", op: op, left: left, right: pMultiplicative(p) };
    }
    return left;
  }

  function pMultiplicative(p) {
    var left = pPower(p);
    while (isOp(p, ["*", "/"])) {
      var op = next(p).value;
      left = { type: "bin", op: op, left: left, right: pPower(p) };
    }
    return left;
  }

  function pPower(p) {
    var left = pUnary(p);
    if (isOp(p, ["^"])) {
      next(p);
      return { type: "bin", op: "^", left: left, right: pPower(p) };
    }
    return left;
  }

  function pUnary(p) {
    if (isOp(p, ["-", "+"])) {
      var op = next(p).value;
      return { type: "unary", op: op, arg: pUnary(p) };
    }
    return pPrimary(p);
  }

  function pPrimary(p) {
    var t = next(p);
    if (!t) throw err("#ERROR!", "Expected a value");

    if (t.type === "num" || t.type === "str" || t.type === "bool") {
      return { type: t.type, value: t.value };
    }

    if (t.type === "ref") {
      if (isPunc(p, ":")) {
        next(p);
        var to = next(p);
        if (!to || to.type !== "ref") throw err("#ERROR!", "A range needs two references");
        return { type: "range", from: t.value, to: to.value };
      }
      return { type: "ref", key: t.value };
    }

    if (t.type === "ident") {
      if (!isPunc(p, "(")) throw err("#NAME?", "Unknown name " + t.value);
      next(p);
      var args = [];
      if (isPunc(p, ")")) {
        next(p);
        return { type: "call", name: t.value, args: args };
      }
      while (true) {
        args.push(pComparison(p));
        var close = next(p);
        if (!close) throw err("#ERROR!", "Unclosed function " + t.value);
        if (close.type === "punc" && close.value === ")") break;
        if (!(close.type === "punc" && close.value === ",")) {
          throw err("#ERROR!", "Expected , or ) in " + t.value);
        }
      }
      return { type: "call", name: t.value, args: args };
    }

    if (t.type === "punc" && t.value === "(") {
      var inner = pComparison(p);
      var end = next(p);
      if (!end || end.value !== ")") throw err("#ERROR!", "Missing closing bracket");
      return inner;
    }

    throw err("#ERROR!", "Unexpected " + t.value);
  }

  function Evaluator(cells) {
    this.cells = cells;
    this.memo = new Map();
    this.visiting = new Set();
  }

  Evaluator.prototype.value = function (key) {
    if (!inGrid(key)) return err("#REF!");
    if (this.memo.has(key)) return this.memo.get(key);

    var cell = this.cells.get(key);
    var raw = cell && typeof cell.raw === "string" ? cell.raw : "";
    if (raw === "") { this.memo.set(key, ""); return ""; }
    if (raw.charAt(0) !== "=") {
      var literal = literalValue(raw);
      this.memo.set(key, literal);
      return literal;
    }

    if (this.visiting.has(key)) {
      var cyc = err("#CYCLE!", "Circular reference at " + key);
      this.memo.set(key, cyc);
      return cyc;
    }

    this.visiting.add(key);
    var out;
    try {
      out = this.node(parseFormula(raw.slice(1)));
    } catch (ex) {
      out = isError(ex) ? ex : err("#ERROR!", ex && ex.message ? ex.message : "");
    }
    this.visiting.delete(key);
    this.memo.set(key, out);
    return out;
  };

  Evaluator.prototype.range = function (from, to) {
    var a = parseKey(from);
    var b = parseKey(to);
    if (!a || !b) return err("#REF!");
    var rows = Math.abs(b.row - a.row) + 1;
    var cols = Math.abs(b.col - a.col) + 1;
    if (rows * cols > 4000) return err("#REF!", "Range is too large");
    var out = [];
    var r1 = Math.min(a.row, b.row), r2 = Math.max(a.row, b.row);
    var c1 = Math.min(a.col, b.col), c2 = Math.max(a.col, b.col);
    for (var r = r1; r <= r2; r++) {
      for (var c = c1; c <= c2; c++) out.push(this.value(keyOf(c, r)));
    }
    return out;
  };

  Evaluator.prototype.node = function (node) {
    if (node.type === "num" || node.type === "str" || node.type === "bool") return node.value;
    if (node.type === "ref") return this.value(node.key);
    if (node.type === "range") return { range: this.range(node.from, node.to) };
    if (node.type === "unary") {
      var v = numeric(this.node(node.arg));
      if (isError(v)) return v;
      return node.op === "-" ? -v : v;
    }
    if (node.type === "bin") return this.binary(node);
    if (node.type === "call") return this.call(node);
    return err("#ERROR!");
  };

  Evaluator.prototype.binary = function (node) {
    var a = this.node(node.left);
    var b = this.node(node.right);
    if (isError(a)) return a;
    if (isError(b)) return b;
    if (a && a.range) return err("#VALUE!");
    if (b && b.range) return err("#VALUE!");

    if (node.op === "&") {
      var as = textual(a);
      if (isError(as)) return as;
      var bs = textual(b);
      if (isError(bs)) return bs;
      return as + bs;
    }

    if (node.op === "=" || node.op === "<>" || node.op === "<" || node.op === ">" ||
        node.op === "<=" || node.op === ">=") {
      var c = compare(a, b);
      if (isError(c)) return c;
      if (node.op === "=") return c === 0;
      if (node.op === "<>") return c !== 0;
      if (node.op === "<") return c < 0;
      if (node.op === ">") return c > 0;
      if (node.op === "<=") return c <= 0;
      return c >= 0;
    }

    var an = numeric(a);
    if (isError(an)) return an;
    var bn = numeric(b);
    if (isError(bn)) return bn;

    if (node.op === "+") return an + bn;
    if (node.op === "-") return an - bn;
    if (node.op === "*") return an * bn;
    if (node.op === "/") return bn === 0 ? err("#DIV/0!") : an / bn;
    if (node.op === "^") {
      var p = Math.pow(an, bn);
      return isFinite(p) ? p : err("#NUM!");
    }
    return err("#ERROR!");
  };

  Evaluator.prototype.call = function (node) {
    var i;

    if (node.name === "IF") {
      if (node.args.length < 2 || node.args.length > 3) return err("#VALUE!", "IF takes two or three arguments");
      var cond = this.node(node.args[0]);
      if (isError(cond)) return cond;
      if (truthy(cond)) return this.node(node.args[1]);
      return node.args.length === 3 ? this.node(node.args[2]) : false;
    }

    if (node.name === "IFERROR") {
      if (node.args.length < 1 || node.args.length > 2) return err("#VALUE!", "IFERROR takes one or two arguments");
      var value = this.node(node.args[0]);
      if (isError(value)) return node.args.length === 2 ? this.node(node.args[1]) : "";
      return value;
    }

    var fn = FUNCTIONS[node.name];
    if (!fn) return err("#NAME?", "Unknown function " + node.name);

    var args = [];
    for (i = 0; i < node.args.length; i++) {
      var v = this.node(node.args[i]);
      if (isError(v)) return v;
      if (v && v.range) {
        for (var j = 0; j < v.range.length; j++) {
          if (isError(v.range[j])) return v.range[j];
          args.push(v.range[j]);
        }
      } else {
        args.push(v);
      }
    }

    return fn(args);
  };

  function numeric(v) {
    if (isError(v)) return v;
    if (v && v.range) return err("#VALUE!");
    if (v === "" || v === null || v === undefined) return 0;
    if (typeof v === "number") return isFinite(v) ? v : err("#NUM!");
    if (typeof v === "boolean") return v ? 1 : 0;
    var s = String(v).trim().replace(/,/g, "");
    if (s === "") return 0;
    var n = Number(s);
    return isNaN(n) ? err("#VALUE!") : n;
  }

  function textual(v) {
    if (isError(v)) return v;
    if (v && v.range) return err("#VALUE!");
    if (v === "" || v === null || v === undefined) return "";
    if (typeof v === "number") return String(v);
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    return String(v);
  }

  function truthy(v) {
    if (typeof v === "number") return v !== 0;
    if (typeof v === "boolean") return v;
    return v !== "" && v !== null && v !== undefined;
  }

  function compare(a, b) {
    if (typeof a === "number" && typeof b === "number") return a < b ? -1 : a > b ? 1 : 0;
    if (typeof a === "boolean" && typeof b === "boolean") return a === b ? 0 : a ? 1 : -1;
    var as = textual(a);
    if (isError(as)) return as;
    var bs = textual(b);
    if (isError(bs)) return bs;
    return as < bs ? -1 : as > bs ? 1 : 0;
  }

  function nums(args) {
    var out = [];
    for (var i = 0; i < args.length; i++) {
      if (typeof args[i] === "number") out.push(args[i]);
    }
    return out;
  }

  var FUNCTIONS = {
    SUM: function (a) {
      var n = nums(a);
      var total = 0;
      for (var i = 0; i < n.length; i++) total += n[i];
      return total;
    },

    AVERAGE: function (a) {
      var n = nums(a);
      if (!n.length) return err("#DIV/0!");
      var total = 0;
      for (var i = 0; i < n.length; i++) total += n[i];
      return total / n.length;
    },

    MIN: function (a) {
      var n = nums(a);
      return n.length ? Math.min.apply(null, n) : 0;
    },

    MAX: function (a) {
      var n = nums(a);
      return n.length ? Math.max.apply(null, n) : 0;
    },

    COUNT: function (a) { return nums(a).length; },

    COUNTA: function (a) {
      var count = 0;
      for (var i = 0; i < a.length; i++) if (a[i] !== "") count++;
      return count;
    },

    AND: function (a) {
      for (var i = 0; i < a.length; i++) if (!truthy(a[i])) return false;
      return a.length > 0;
    },

    OR: function (a) {
      for (var i = 0; i < a.length; i++) if (truthy(a[i])) return true;
      return false;
    },

    NOT: function (a) { return !truthy(a[0]); },

    ROUND: function (a) {
      var n = numeric(a[0]);
      if (isError(n)) return n;
      var d = a.length > 1 ? numeric(a[1]) : 0;
      if (isError(d)) return d;
      d = Math.trunc(d);
      var f = Math.pow(10, d);
      var x = n * f;
      return (Math.sign(x) * Math.round(Math.abs(x) + 1e-9)) / f;
    },

    ABS: function (a) {
      var n = numeric(a[0]);
      return isError(n) ? n : Math.abs(n);
    },

    SQRT: function (a) {
      var n = numeric(a[0]);
      if (isError(n)) return n;
      return n < 0 ? err("#NUM!") : Math.sqrt(n);
    },

    POWER: function (a) {
      if (a.length < 2) return err("#VALUE!", "POWER needs two arguments");
      var x = numeric(a[0]);
      if (isError(x)) return x;
      var y = numeric(a[1]);
      if (isError(y)) return y;
      var p = Math.pow(x, y);
      return isFinite(p) ? p : err("#NUM!");
    },

    MOD: function (a) {
      if (a.length < 2) return err("#VALUE!", "MOD needs two arguments");
      var x = numeric(a[0]);
      if (isError(x)) return x;
      var y = numeric(a[1]);
      if (isError(y)) return y;
      if (y === 0) return err("#DIV/0!");
      return ((x % y) + y) % y;
    },

    CONCAT: function (a) {
      var s = "";
      for (var i = 0; i < a.length; i++) {
        var t = textual(a[i]);
        if (isError(t)) return t;
        s += t;
      }
      return s;
    },

    LEN: function (a) {
      var t = textual(a[0]);
      return isError(t) ? t : t.length;
    },

    LEFT: function (a) {
      var t = textual(a[0]);
      if (isError(t)) return t;
      var n = a.length > 1 ? numeric(a[1]) : 1;
      if (isError(n)) return n;
      n = Math.trunc(n);
      if (n < 0) return err("#VALUE!");
      return t.slice(0, n);
    },

    RIGHT: function (a) {
      var t = textual(a[0]);
      if (isError(t)) return t;
      var n = a.length > 1 ? numeric(a[1]) : 1;
      if (isError(n)) return n;
      n = Math.trunc(n);
      if (n < 0) return err("#VALUE!");
      return n >= t.length ? t : t.slice(t.length - n);
    },

    MID: function (a) {
      if (a.length < 3) return err("#VALUE!", "MID needs three arguments");
      var t = textual(a[0]);
      if (isError(t)) return t;
      var start = numeric(a[1]);
      if (isError(start)) return start;
      var len = numeric(a[2]);
      if (isError(len)) return len;
      start = Math.trunc(start);
      len = Math.trunc(len);
      if (start < 1 || len < 0) return err("#VALUE!");
      return t.substr(start - 1, len);
    },

    UPPER: function (a) {
      var t = textual(a[0]);
      return isError(t) ? t : t.toUpperCase();
    },

    LOWER: function (a) {
      var t = textual(a[0]);
      return isError(t) ? t : t.toLowerCase();
    },

    TRIM: function (a) {
      var t = textual(a[0]);
      return isError(t) ? t : t.trim().replace(/\s+/g, " ");
    }
  };

  var MONTHS = ["Dec 2026", "Jan 2027", "Feb 2027", "Mar 2027", "Apr 2027", "May 2027",
    "Jun 2027", "Jul 2027", "Aug 2027", "Sep 2027", "Oct 2027", "Nov 2027"];

  var SEED = {
    A1: { raw: "Studio runway", bold: true },
    A2: { raw: "Twelve months", italic: true },
    A4: { raw: "Month", bold: true },
    B4: { raw: "Revenue ($)", bold: true },
    C4: { raw: "Costs ($)", bold: true },
    D4: { raw: "Net", bold: true },
    E4: { raw: "Cash", bold: true },
    F4: { raw: "Runway", bold: true },
    A18: { raw: "Totals", bold: true },
    B18: { raw: "=SUM(B5:B16)", bold: true, format: "currency" },
    C18: { raw: "=SUM(C5:C16)", bold: true, format: "currency" },
    D18: { raw: "=SUM(D5:D16)", bold: true, format: "currency" },
    E18: { raw: "=E16", bold: true, format: "currency" },
    A19: { raw: "Average net" },
    D19: { raw: "=ROUND(AVERAGE(D5:D16),0)", format: "currency" },
    A20: { raw: "Best month" },
    D20: { raw: "=MAX(D5:D16)", format: "currency" },
    A21: { raw: "Worst month" },
    D21: { raw: "=MIN(D5:D16)", format: "currency" },
    A23: { raw: "Model inputs", bold: true },
    A24: { raw: "Starting cash" },
    B24: { raw: "48000", format: "currency" },
    A25: { raw: "Revenue growth" },
    B25: { raw: "0.09", format: "percent" },
    A26: { raw: "Cost growth" },
    B26: { raw: "0.015", format: "percent" }
  };

  (function seedRows() {
    for (var i = 0; i < 12; i++) {
      var r = 5 + i;
      var p = r - 1;
      SEED["A" + r] = { raw: MONTHS[i] };
      SEED["B" + r] = {
        raw: i === 0 ? "4200" : "=ROUND(B" + p + "*(1+$B$25),0)",
        format: "currency"
      };
      SEED["C" + r] = {
        raw: i === 0 ? "9100" : "=ROUND(C" + p + "*(1+$B$26),0)",
        format: "currency"
      };
      SEED["D" + r] = { raw: "=B" + r + "-C" + r, format: "currency" };
      SEED["E" + r] = {
        raw: i === 0 ? "=$B$24+D5" : "=E" + p + "+D" + r,
        format: "currency"
      };
      SEED["F" + r] = {
        raw: '=IF(E' + r + '<=0,0,IF(D' + r + '<0,ROUND(E' + r + '/-D' + r + ',1),""))'
      };
    }
  })();

  function seedCells() {
    var map = new Map();
    Object.keys(SEED).forEach(function (key) {
      map.set(key, Object.assign({}, SEED[key]));
    });
    return map;
  }

  var state = {
    cells: new Map(),
    values: new Map(),
    active: "A1",
    anchor: "A1",
    editing: false,
    formulas: 0
  };

  var cellEls = new Map();
  var colHeads = [];
  var rowHeads = [];
  var undoStack = [];
  var redoStack = [];
  var saveTimer = null;
  var toastTimer = null;
  var resetTimer = null;
  var resetArmed = false;
  var dragging = false;
  var el = {};

  function stamp(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function loadSheet() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var data = JSON.parse(raw);
      if (!data || !data.cells || typeof data.cells !== "object") return false;
      var map = new Map();
      Object.keys(data.cells).forEach(function (key) {
        if (!inGrid(key)) return;
        var c = data.cells[key];
        if (!c || typeof c !== "object") return;
        var copy = {};
        if (typeof c.raw === "string") copy.raw = c.raw;
        if (c.bold) copy.bold = true;
        if (c.italic) copy.italic = true;
        if (c.align === "left" || c.align === "center" || c.align === "right") copy.align = c.align;
        if (c.format === "number" || c.format === "currency" || c.format === "percent" || c.format === "integer") copy.format = c.format;
        if (copy.raw || copy.bold || copy.italic || copy.align || copy.format) map.set(key, copy);
      });
      if (!map.size) return false;
      state.cells = map;
      if (typeof data.active === "string" && inGrid(data.active)) {
        state.active = data.active;
        state.anchor = data.active;
      }
      if (data.savedAt) el.saveText.textContent = "Saved " + stamp(data.savedAt);
      return true;
    } catch (ex) {
      return false;
    }
  }

  function scheduleSave() {
    el.saveText.textContent = "Saving…";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveSheet, 400);
  }

  function saveSheet() {
    try {
      var cells = {};
      state.cells.forEach(function (cell, key) {
        cells[key] = Object.assign({}, cell);
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        v: 1,
        savedAt: Date.now(),
        active: state.active,
        cells: cells
      }));
      el.saveText.textContent = "Saved " + stamp();
    } catch (ex) {
      el.saveText.textContent = "Not saved";
    }
  }

  function recalc() {
    var ev = new Evaluator(state.cells);
    state.values = new Map();
    state.formulas = 0;
    for (var c = 0; c < COLS; c++) {
      for (var r = 1; r <= ROWS; r++) {
        var key = keyOf(c, r);
        var cell = state.cells.get(key);
        if (cell && typeof cell.raw === "string" && cell.raw.charAt(0) === "=") state.formulas++;
        state.values.set(key, ev.value(key));
      }
    }
    el.sheetMeta.textContent = "26 × 60 · " + state.formulas + " formulas";
  }

  function rawOf(key) {
    var cell = state.cells.get(key);
    return cell && typeof cell.raw === "string" ? cell.raw : "";
  }

  function fmtNum(n, digits) {
    if (!isFinite(n)) return "—";
    if (digits === null) {
      if (Number.isInteger(n)) return n.toLocaleString("en-US");
      return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
    }
    return n.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function displayValue(cell, v) {
    if (isError(v)) return v.code;
    if (v === "" || v === null || v === undefined) return "";
    if (typeof v === "number") {
      var f = cell && cell.format ? cell.format : "auto";
      if (f === "currency") return (v < 0 ? "-$" : "$") + fmtNum(Math.abs(v), 2);
      if (f === "percent") return fmtNum(v * 100, 1) + "%";
      if (f === "integer") return fmtNum(Math.round(v), 0);
      if (f === "number") return fmtNum(v, 2);
      return fmtNum(v, null);
    }
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    return String(v);
  }

  function buildGrid() {
    el.grid.innerHTML = "";
    cellEls.clear();
    colHeads = [];
    rowHeads = [];

    var corner = document.createElement("div");
    corner.className = "corner";
    corner.setAttribute("aria-hidden", "true");
    el.grid.appendChild(corner);

    for (var c = 0; c < COLS; c++) {
      var head = document.createElement("div");
      head.className = "col-head";
      head.textContent = colName(c);
      head.dataset.col = String(c);
      head.setAttribute("role", "columnheader");
      el.grid.appendChild(head);
      colHeads.push(head);
    }

    for (var r = 1; r <= ROWS; r++) {
      var rh = document.createElement("div");
      rh.className = "row-head";
      rh.textContent = String(r);
      rh.dataset.row = String(r);
      rh.setAttribute("role", "rowheader");
      el.grid.appendChild(rh);
      rowHeads.push(rh);

      for (var col = 0; col < COLS; col++) {
        var key = keyOf(col, r);
        var cellEl = document.createElement("div");
        cellEl.className = "cell";
        cellEl.dataset.key = key;
        cellEl.id = "cell-" + key;
        cellEl.setAttribute("role", "gridcell");
        el.grid.appendChild(cellEl);
        cellEls.set(key, cellEl);
      }
    }

    el.editor = document.createElement("input");
    el.editor.type = "text";
    el.editor.className = "cell-input";
    el.editor.spellcheck = false;
    el.editor.autocomplete = "off";
    el.editor.hidden = true;
    el.editor.setAttribute("aria-label", "Cell contents");
    el.grid.appendChild(el.editor);
  }

  function renderValues() {
    cellEls.forEach(function (cellEl, key) {
      var cell = state.cells.get(key);
      var value = state.values.get(key);
      var raw = cell && typeof cell.raw === "string" ? cell.raw : "";
      var p = parseKey(key);
      var cls = "cell";

      if (p && p.row % 2 === 0) cls += " is-alt";
      if (raw.charAt(0) === "=") cls += " has-formula";
      if (cell) {
        if (cell.bold) cls += " is-bold";
        if (cell.italic) cls += " is-italic";
        if (cell.align) cls += " align-" + cell.align;
      }
      if (isError(value)) {
        cls += " is-error";
      } else if (typeof value === "number") {
        cls += " is-number";
        if (value < 0) cls += " is-negative";
      }
      if (value === "" || value === null || value === undefined) cls += " is-empty";

      cellEl.className = cls;
      cellEl.textContent = displayValue(cell, value);
      if (isError(value)) {
        cellEl.title = value.detail || value.code;
      } else if (raw.charAt(0) === "=") {
        cellEl.title = raw;
      } else {
        cellEl.removeAttribute("title");
      }
    });
  }

  function bounds(a, b) {
    var p = parseKey(a);
    var q = parseKey(b);
    return {
      c1: Math.min(p.col, q.col),
      c2: Math.max(p.col, q.col),
      r1: Math.min(p.row, q.row),
      r2: Math.max(p.row, q.row)
    };
  }

  function paintSelection() {
    var b = bounds(state.anchor, state.active);
    cellEls.forEach(function (cellEl, key) {
      var p = parseKey(key);
      var inside = p.col >= b.c1 && p.col <= b.c2 && p.row >= b.r1 && p.row <= b.r2;
      cellEl.classList.toggle("is-selected", inside && key !== state.active);
      cellEl.classList.toggle("is-active", key === state.active);
    });
    for (var c = 0; c < colHeads.length; c++) {
      colHeads[c].classList.toggle("is-active", c >= b.c1 && c <= b.c2);
    }
    for (var r = 0; r < rowHeads.length; r++) {
      rowHeads[r].classList.toggle("is-active", r + 1 >= b.r1 && r + 1 <= b.r2);
    }
    el.grid.setAttribute("aria-activedescendant", "cell-" + state.active);
  }

  function renderToolState() {
    var cell = state.cells.get(state.active);
    eBtn("bold").classList.toggle("is-on", !!(cell && cell.bold));
    eBtn("italic").classList.toggle("is-on", !!(cell && cell.italic));
    eBtn("left").classList.toggle("is-on", !!(cell && cell.align === "left"));
    eBtn("center").classList.toggle("is-on", !!(cell && cell.align === "center"));
    eBtn("right").classList.toggle("is-on", !!(cell && cell.align === "right"));
    el.formatSelect.value = cell && cell.format ? cell.format : "auto";
    eBtn("undo").disabled = undoStack.length === 0;
    eBtn("redo").disabled = redoStack.length === 0;
  }

  function eBtn(cmd) {
    return el.gridWrap.parentNode.querySelector('.tb[data-cmd="' + cmd + '"]');
  }

  function renderStats() {
    var b = bounds(state.anchor, state.active);
    var count = 0;
    var filled = 0;
    var total = 0;
    var nums = 0;
    for (var r = b.r1; r <= b.r2; r++) {
      for (var c = b.c1; c <= b.c2; c++) {
        count++;
        var v = state.values.get(keyOf(c, r));
        if (v !== "" && v !== null && v !== undefined) filled++;
        if (typeof v === "number") { nums++; total += v; }
      }
    }
    var label = b.c1 === b.c2 && b.r1 === b.r2
      ? state.active
      : keyOf(b.c1, b.r1) + ":" + keyOf(b.c2, b.r2);
    var parts = [label, count + (count === 1 ? " cell" : " cells")];
    if (filled !== count) parts.push(filled + " filled");
    if (nums) {
      parts.push("Sum " + fmtNum(total, null));
      parts.push("Avg " + fmtNum(total / nums, null));
    }
    el.stats.textContent = parts.join(" · ");
    el.selectionInfo.textContent = state.active;
  }

  function renderChrome() {
    el.nameBox.textContent = state.active;
    if (document.activeElement !== el.formulaInput) {
      el.formulaInput.value = rawOf(state.active);
    }
    renderStats();
    renderToolState();
  }

  function renderAll() {
    renderValues();
    paintSelection();
    renderChrome();
  }

  function afterChange() {
    recalc();
    renderAll();
    scheduleSave();
  }

  function ensureVisible(key) {
    var cellEl = cellEls.get(key);
    if (!cellEl) return;
    var left = cellEl.offsetLeft;
    var top = cellEl.offsetTop;
    var w = cellEl.offsetWidth;
    var h = cellEl.offsetHeight;
    var headW = 44;
    var headH = 30;
    if (left < el.gridWrap.scrollLeft + headW) {
      el.gridWrap.scrollLeft = Math.max(0, left - headW);
    } else if (left + w > el.gridWrap.scrollLeft + el.gridWrap.clientWidth) {
      el.gridWrap.scrollLeft = left + w - el.gridWrap.clientWidth;
    }
    if (top < el.gridWrap.scrollTop + headH) {
      el.gridWrap.scrollTop = Math.max(0, top - headH);
    } else if (top + h > el.gridWrap.scrollTop + el.gridWrap.clientHeight) {
      el.gridWrap.scrollTop = top + h - el.gridWrap.clientHeight;
    }
  }

  function select(key, extend) {
    if (!inGrid(key)) return;
    state.active = key;
    if (!extend) state.anchor = key;
    paintSelection();
    renderChrome();
    ensureVisible(key);
  }

  function move(dc, dr, extend) {
    var p = parseKey(state.active);
    var c = Math.min(COLS - 1, Math.max(0, p.col + dc));
    var r = Math.min(ROWS, Math.max(1, p.row + dr));
    select(keyOf(c, r), extend);
  }

  function selectionKeys() {
    var b = bounds(state.anchor, state.active);
    var keys = [];
    for (var r = b.r1; r <= b.r2; r++) {
      for (var c = b.c1; c <= b.c2; c++) keys.push(keyOf(c, r));
    }
    return keys;
  }

  function positionEditor() {
    var cellEl = cellEls.get(state.active);
    var ed = el.editor;
    ed.style.left = cellEl.offsetLeft + "px";
    ed.style.top = cellEl.offsetTop + "px";
    ed.style.width = cellEl.offsetWidth + "px";
    ed.style.height = cellEl.offsetHeight + "px";
  }

  function startEdit(initial) {
    if (state.editing) return;
    ensureVisible(state.active);
    positionEditor();
    state.editing = true;
    el.editor.value = initial === undefined ? rawOf(state.active) : initial;
    el.editor.hidden = false;
    el.editor.focus();
    var end = el.editor.value.length;
    el.editor.setSelectionRange(end, end);
  }

  function commitEdit(direction) {
    if (!state.editing) return;
    var key = state.active;
    var value = el.editor.value;
    state.editing = false;
    el.editor.hidden = true;
    if (value !== rawOf(key)) {
      pushUndo();
      setRaw(key, value);
      afterChange();
    }
    el.grid.focus({ preventScroll: true });
    if (direction === "down") move(0, 1, false);
    else if (direction === "up") move(0, -1, false);
    else if (direction === "right") move(1, 0, false);
    else if (direction === "left") move(-1, 0, false);
  }

  function cancelEdit() {
    if (!state.editing) return;
    state.editing = false;
    el.editor.hidden = true;
    el.grid.focus({ preventScroll: true });
    renderChrome();
  }

  function cleanup(key) {
    var cell = state.cells.get(key);
    if (!cell) return;
    if (!cell.raw && !cell.bold && !cell.italic && !cell.align && !cell.format) {
      state.cells.delete(key);
    }
  }

  function ensureCell(key) {
    var cell = state.cells.get(key);
    if (!cell) { cell = {}; state.cells.set(key, cell); }
    return cell;
  }

  function setRaw(key, raw) {
    var cell = state.cells.get(key);
    if (raw === "") {
      if (cell) { delete cell.raw; cleanup(key); }
      return;
    }
    ensureCell(key).raw = String(raw);
  }

  function clearSelection() {
    var keys = selectionKeys().filter(function (key) { return rawOf(key) !== ""; });
    if (!keys.length) return;
    pushUndo();
    keys.forEach(function (key) {
      var cell = state.cells.get(key);
      if (cell) { delete cell.raw; cleanup(key); }
    });
    afterChange();
  }

  function applyStyle(patch) {
    pushUndo();
    selectionKeys().forEach(function (key) {
      var cell = ensureCell(key);
      Object.keys(patch).forEach(function (prop) {
        if (patch[prop] === null) delete cell[prop];
        else cell[prop] = patch[prop];
      });
      cleanup(key);
    });
    afterChange();
  }

  function snapshot() {
    var cells = new Map();
    state.cells.forEach(function (cell, key) { cells.set(key, Object.assign({}, cell)); });
    return { cells: cells, active: state.active, anchor: state.anchor };
  }

  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack.length = 0;
  }

  function restore(snap) {
    state.cells = snap.cells;
    state.active = snap.active;
    state.anchor = snap.anchor;
    if (el.editor && !el.editor.hidden) {
      el.editor.hidden = true;
      state.editing = false;
    }
    afterChange();
    ensureVisible(state.active);
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    restore(undoStack.pop());
    toast("Undo");
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    restore(redoStack.pop());
    toast("Redo");
  }

  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove("is-on"); }, 2200);
  }

  function writeClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (ex) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function copySelection(cut) {
    var b = bounds(state.anchor, state.active);
    var lines = [];
    for (var r = b.r1; r <= b.r2; r++) {
      var row = [];
      for (var c = b.c1; c <= b.c2; c++) row.push(rawOf(keyOf(c, r)));
      lines.push(row.join("\t"));
    }
    var count = (b.c2 - b.c1 + 1) * (b.r2 - b.r1 + 1);
    writeClipboard(lines.join("\n")).then(function () {
      toast((cut ? "Cut " : "Copied ") + count + (count === 1 ? " cell" : " cells"));
    });
    if (cut) clearSelection();
  }

  function pasteText(text) {
    var rows = String(text).replace(/\r/g, "").replace(/\n$/, "").split("\n");
    if (!rows.length) return;
    var start = parseKey(state.active);
    pushUndo();
    var placed = 0;
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r].split("\t");
      for (var c = 0; c < row.length; c++) {
        var col = start.col + c;
        var line = start.row + r;
        if (col < COLS && line <= ROWS) { setRaw(keyOf(col, line), row[c]); placed++; }
      }
    }
    afterChange();
    toast("Pasted " + placed + (placed === 1 ? " cell" : " cells"));
  }

  function toggleStyle(prop) {
    var cell = state.cells.get(state.active);
    var patch = {};
    patch[prop] = cell && cell[prop] ? null : true;
    applyStyle(patch);
  }

  function setAlign(value) {
    var cell = state.cells.get(state.active);
    var patch = { align: cell && cell.align === value ? null : value };
    applyStyle(patch);
  }

  function onGridKey(e) {
    if (state.editing) return;
    var key = e.key;
    var meta = e.ctrlKey || e.metaKey;

    if (meta && !e.altKey) {
      var k = key.toLowerCase();
      if (k === "c") { e.preventDefault(); copySelection(false); return; }
      if (k === "x") { e.preventDefault(); copySelection(true); return; }
      if (k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (k === "y") { e.preventDefault(); redo(); return; }
      if (k === "b") { e.preventDefault(); toggleStyle("bold"); return; }
      if (k === "i") { e.preventDefault(); toggleStyle("italic"); return; }
      if (k === "a") {
        e.preventDefault();
        state.anchor = keyOf(COLS - 1, ROWS);
        state.active = "A1";
        paintSelection();
        renderChrome();
        ensureVisible("A1");
        return;
      }
    }

    if (key === "ArrowUp") { e.preventDefault(); move(0, -1, e.shiftKey); return; }
    if (key === "ArrowDown") { e.preventDefault(); move(0, 1, e.shiftKey); return; }
    if (key === "ArrowLeft") { e.preventDefault(); move(-1, 0, e.shiftKey); return; }
    if (key === "ArrowRight") { e.preventDefault(); move(1, 0, e.shiftKey); return; }

    if (key === "Enter") { e.preventDefault(); move(0, e.shiftKey ? -1 : 1, false); return; }
    if (key === "Tab") { e.preventDefault(); move(e.shiftKey ? -1 : 1, 0, false); return; }
    if (key === "F2") { e.preventDefault(); startEdit(); return; }
    if (key === "Delete" || key === "Backspace") { e.preventDefault(); clearSelection(); return; }
    if (key === "Escape") {
      state.anchor = state.active;
      paintSelection();
      return;
    }
    if (key === "Home") { e.preventDefault(); select(keyOf(0, parseKey(state.active).row), false); return; }
    if (key === "End") {
      e.preventDefault();
      var row = parseKey(state.active).row;
      var last = 0;
      for (var c = COLS - 1; c >= 0; c--) {
        if (rawOf(keyOf(c, row)) !== "") { last = c; break; }
      }
      select(keyOf(last, row), false);
      return;
    }
    if (key === "PageUp") { e.preventDefault(); move(0, -10, e.shiftKey); return; }
    if (key === "PageDown") { e.preventDefault(); move(0, 10, e.shiftKey); return; }

    if (key.length === 1 && !meta && !e.altKey) {
      e.preventDefault();
      startEdit(key);
    }
  }

  function applyFormulaBar() {
    var raw = el.formulaInput.value;
    if (raw === rawOf(state.active)) return;
    pushUndo();
    setRaw(state.active, raw);
    afterChange();
  }

  function exportCSV() {
    var b = null;
    state.cells.forEach(function (cell, key) {
      if (!cell.raw) return;
      var p = parseKey(key);
      if (!p) return;
      if (!b) b = { c1: p.col, c2: p.col, r1: p.row, r2: p.row };
      b.c1 = Math.min(b.c1, p.col);
      b.c2 = Math.max(b.c2, p.col);
      b.r1 = Math.min(b.r1, p.row);
      b.r2 = Math.max(b.r2, p.row);
    });

    if (!b) { toast("Nothing to export yet"); return; }

    var lines = [];
    for (var r = b.r1; r <= b.r2; r++) {
      var row = [];
      for (var c = b.c1; c <= b.c2; c++) {
        var v = state.values.get(keyOf(c, r));
        var s = isError(v) ? v.code : (v === null || v === undefined ? "" : String(v));
        if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
        row.push(s);
      }
      lines.push(row.join(","));
    }

    var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "abacus-runway.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    toast("Exported " + lines.length + " rows as CSV");
  }

  function parseCSV(text) {
    text = String(text).replace(/^\ufeff/, "");
    var rows = [];
    var row = [];
    var cur = "";
    var quoted = false;
    var i = 0;
    while (i < text.length) {
      var ch = text.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { cur += '"'; i += 2; continue; }
          quoted = false;
          i++;
          continue;
        }
        cur += ch;
        i++;
        continue;
      }
      if (ch === '"') { quoted = true; i++; continue; }
      if (ch === ",") { row.push(cur); cur = ""; i++; continue; }
      if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; i++; continue; }
      if (ch === "\r") { i++; continue; }
      cur += ch;
      i++;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  function importCSV(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var rows = parseCSV(String(reader.result));
        if (!rows.length) { toast("That file is empty"); return; }
        pushUndo();
        state.cells = new Map();
        for (var r = 0; r < rows.length && r < ROWS; r++) {
          for (var c = 0; c < rows[r].length && c < COLS; c++) {
            if (rows[r][c] !== "") setRaw(keyOf(c, r + 1), rows[r][c]);
          }
        }
        state.active = "A1";
        state.anchor = "A1";
        afterChange();
        toast("Imported " + rows.length + " rows");
      } catch (ex) {
        toast("Could not read that CSV");
      }
    };
    reader.onerror = function () { toast("Could not read that file"); };
    reader.readAsText(file);
  }

  function resetSheet(btn) {
    if (!resetArmed) {
      resetArmed = true;
      btn.textContent = "Confirm";
      btn.classList.add("is-armed");
      clearTimeout(resetTimer);
      resetTimer = setTimeout(function () {
        resetArmed = false;
        btn.textContent = "Reset";
        btn.classList.remove("is-armed");
      }, 3000);
      return;
    }
    resetArmed = false;
    clearTimeout(resetTimer);
    btn.textContent = "Reset";
    btn.classList.remove("is-armed");
    pushUndo();
    state.cells = seedCells();
    state.active = "A1";
    state.anchor = "A1";
    afterChange();
    toast("Sample model restored");
  }

  function cacheEls() {
    el.grid = document.getElementById("grid");
    el.gridWrap = document.getElementById("gridWrap");
    el.nameBox = document.getElementById("nameBox");
    el.formulaInput = document.getElementById("formulaInput");
    el.selectionInfo = document.getElementById("selectionInfo");
    el.stats = document.getElementById("stats");
    el.sheetMeta = document.getElementById("sheetMeta");
    el.saveText = document.getElementById("saveText");
    el.toast = document.getElementById("toast");
    el.csvFile = document.getElementById("csvFile");
    el.formatSelect = document.getElementById("formatSelect");
  }

  function bindEvents() {
    el.grid.addEventListener("keydown", onGridKey);

    el.grid.addEventListener("mousedown", function (e) {
      var cellEl = e.target.closest(".cell");
      if (cellEl) {
        if (state.editing) commitEdit();
        if (e.button !== 0) return;
        select(cellEl.dataset.key, e.shiftKey);
        dragging = true;
        e.preventDefault();
        el.grid.focus({ preventScroll: true });
        return;
      }
      var colHead = e.target.closest(".col-head");
      if (colHead) {
        var c = Number(colHead.dataset.col);
        state.anchor = keyOf(c, ROWS);
        state.active = keyOf(c, 1);
        paintSelection();
        renderChrome();
        return;
      }
      var rowHead = e.target.closest(".row-head");
      if (rowHead) {
        var r = Number(rowHead.dataset.row);
        state.anchor = keyOf(COLS - 1, r);
        state.active = keyOf(0, r);
        paintSelection();
        renderChrome();
      }
    });

    el.grid.addEventListener("mouseover", function (e) {
      if (!dragging) return;
      var cellEl = e.target.closest(".cell");
      if (cellEl) select(cellEl.dataset.key, true);
    });

    document.addEventListener("mouseup", function () { dragging = false; });

    el.grid.addEventListener("dblclick", function (e) {
      var cellEl = e.target.closest(".cell");
      if (!cellEl) return;
      select(cellEl.dataset.key, false);
      startEdit();
    });

    el.grid.addEventListener("paste", function (e) {
      if (state.editing) return;
      var text = (e.clipboardData || window.clipboardData).getData("text/plain");
      if (!text) return;
      e.preventDefault();
      pasteText(text);
    });

    el.editor.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        commitEdit(e.shiftKey ? "up" : "down");
      } else if (e.key === "Tab") {
        e.preventDefault();
        commitEdit(e.shiftKey ? "left" : "right");
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelEdit();
      }
      e.stopPropagation();
    });

    el.editor.addEventListener("blur", function () {
      if (state.editing) commitEdit();
    });

    el.formulaInput.addEventListener("focus", function () {
      el.formulaInput.value = rawOf(state.active);
    });

    el.formulaInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        applyFormulaBar();
        el.grid.focus({ preventScroll: true });
      } else if (e.key === "Escape") {
        e.preventDefault();
        el.formulaInput.value = rawOf(state.active);
        el.grid.focus({ preventScroll: true });
      }
      e.stopPropagation();
    });

    el.formulaInput.addEventListener("blur", applyFormulaBar);

    el.formatSelect.addEventListener("change", function () {
      var value = el.formatSelect.value;
      applyStyle({ format: value === "auto" ? null : value });
      el.grid.focus({ preventScroll: true });
    });

    el.csvFile.addEventListener("change", function () {
      var file = el.csvFile.files && el.csvFile.files[0];
      if (file) importCSV(file);
      el.csvFile.value = "";
    });

    document.addEventListener("click", function (e) {
      var btn = e.target.closest(".tb[data-cmd]");
      if (!btn) return;
      var cmd = btn.dataset.cmd;
      if (cmd === "bold" || cmd === "italic") toggleStyle(cmd);
      else if (cmd === "left" || cmd === "center" || cmd === "right") setAlign(cmd);
      else if (cmd === "undo") undo();
      else if (cmd === "redo") redo();
      else if (cmd === "import") el.csvFile.click();
      else if (cmd === "export") exportCSV();
      else if (cmd === "reset") resetSheet(btn);
      if (cmd !== "import" && cmd !== "export" && cmd !== "reset") {
        el.grid.focus({ preventScroll: true });
      }
    });
  }

  function init() {
    cacheEls();
    buildGrid();
    var loaded = loadSheet();
    if (!loaded) state.cells = seedCells();
    recalc();
    renderAll();
    bindEvents();
    ensureVisible(state.active);
    if (!loaded) {
      el.saveText.textContent = "Sample loaded";
      saveSheet();
    }
    window.Abacus = {
      state: state,
      evaluate: function (src) {
        var ev = new Evaluator(state.cells);
        return ev.node(parseFormula(String(src).replace(/^=/, "")));
      },
      setCell: function (key, raw) { setRaw(key, raw); afterChange(); },
      recalc: recalc,
      render: renderAll,
      reset: function () { state.cells = seedCells(); afterChange(); },
      parse: parseFormula,
      tokenize: tokenize,
      display: displayValue
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

