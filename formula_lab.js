(function () {
  const CONSTS = { pi: Math.PI, e: Math.E };
  const FUNCS = {
    sqrt: (x) => Math.sqrt(x),
    abs: (x) => Math.abs(x),
    sin: (x) => Math.sin(x),
    cos: (x) => Math.cos(x),
    tan: (x) => Math.tan(x),
    sind: (x) => Math.sin((x * Math.PI) / 180),
    cosd: (x) => Math.cos((x * Math.PI) / 180),
    tand: (x) => Math.tan((x * Math.PI) / 180),
    asin: (x) => Math.asin(x),
    acos: (x) => Math.acos(x),
    atan: (x) => Math.atan(x),
    ln: (x) => Math.log(x),
    log: (x) => Math.log(x),
    log10: (x) => Math.log10(x),
    exp: (x) => Math.exp(x),
    pow: (a, b) => Math.pow(a, b),
    min: (...a) => Math.min(...a),
    max: (...a) => Math.max(...a),
  };

  function tokenize(expr) {
    const tokens = [];
    const s = String(expr || '');
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < s.length && s[i + 1] >= '0' && s[i + 1] <= '9')) {
        let start = i;
        while (i < s.length && ((s[i] >= '0' && s[i] <= '9') || s[i] === '.')) i++;
        if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
          let j = i + 1;
          if (j < s.length && (s[j] === '+' || s[j] === '-')) j++;
          if (j < s.length && s[j] >= '0' && s[j] <= '9') {
            i = j;
            while (i < s.length && s[i] >= '0' && s[i] <= '9') i++;
          }
        }
        const num = Number(s.slice(start, i));
        if (!Number.isFinite(num)) return null;
        tokens.push({ type: 'num', value: num });
        continue;
      }
      if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
        let start = i;
        while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) i++;
        tokens.push({ type: 'id', value: s.slice(start, i) });
        continue;
      }
      if (ch === '*' && s[i + 1] === '*') {
        tokens.push({ type: 'op', value: '^' });
        i += 2;
        continue;
      }
      if ('+-*/^(),'.includes(ch)) {
        tokens.push({ type: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', value: ch });
        i++;
        continue;
      }
      return null;
    }
    return tokens;
  }

  function evaluateExpr(expr, env = {}) {
    const cleaned = String(expr || '')
      .replace(/×|·/g, '*')
      .replace(/−|–/g, '-')
      .trim();
    if (!cleaned || cleaned.length > 240) return NaN;
    const tokens = tokenize(cleaned);
    if (!tokens || !tokens.length) return NaN;

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseAddSub() {
      let left = parseMulDiv();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseMulDiv() {
      let left = parseUnary();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        const op = consume().value;
        const right = parseUnary();
        left = op === '*' ? left * right : left / right;
      }
      return left;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const val = parseUnary();
        return op === '-' ? -val : val;
      }
      return parsePower();
    }

    function parsePower() {
      let base = parsePrimary();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        const exp = parseUnary();
        if (Math.abs(exp) > 200) return NaN;
        return Math.pow(base, exp);
      }
      return base;
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) return NaN;
      if (tok.type === 'num') {
        consume();
        return tok.value;
      }
      if (tok.type === '(') {
        consume();
        const val = parseAddSub();
        if (!peek() || peek().type !== ')') return NaN;
        consume();
        return val;
      }
      if (tok.type === 'id') {
        consume();
        const name = tok.value;
        if (peek() && peek().type === '(') {
          if (!Object.prototype.hasOwnProperty.call(FUNCS, name)) return NaN;
          const fn = FUNCS[name];
          consume();
          const args = [];
          if (!peek() || peek().type !== ')') {
            args.push(parseAddSub());
            while (peek() && peek().type === ',') {
              consume();
              args.push(parseAddSub());
            }
          }
          if (!peek() || peek().type !== ')') return NaN;
          consume();
          return fn(...args);
        }
        if (Object.prototype.hasOwnProperty.call(env, name)) {
          return Number(env[name]);
        }
        if (Object.prototype.hasOwnProperty.call(CONSTS, name)) {
          return CONSTS[name];
        }
        return NaN;
      }
      return NaN;
    }

    const res = parseAddSub();
    if (pos !== tokens.length || !Number.isFinite(res)) return NaN;
    return res;
  }

  const BUILTIN_CATALOG = [
    {
      match: (l, t) => /\bf=m\*?a\b/.test(l) || /второй закон ньютона|ii закон ньютона/.test(t),
      calc: {
        target: 'F',
        target_name: 'Равнодействующая сила',
        target_unit: 'Н',
        expr: 'm * a',
        vars: [
          { id: 'm', symbol: 'm', name: 'Масса тела', unit: 'кг', default: 5, min: 0.1, max: 100, step: 0.1 },
          { id: 'a', symbol: 'a', name: 'Ускорение', unit: 'м/с²', default: 2, min: 0, max: 30, step: 0.1 },
        ],
        plot_var: 'a',
      },
    },
    {
      match: (l, t) => /\bi=u\/r\b/.test(l) || (/закон ома/.test(t) && !/полн/.test(t)),
      calc: {
        target: 'I',
        target_name: 'Сила тока',
        target_unit: 'А',
        expr: 'U / R',
        vars: [
          { id: 'U', symbol: 'U', name: 'Напряжение', unit: 'В', default: 12, min: 0, max: 220, step: 1 },
          { id: 'R', symbol: 'R', name: 'Сопротивление', unit: 'Ом', default: 6, min: 0.5, max: 100, step: 0.5 },
        ],
        plot_var: 'R',
      },
    },
    {
      match: (l, t) => /rhogh/.test(l) || /гидростатическ/.test(t),
      calc: {
        target: 'p',
        target_name: 'Гидростатическое давление',
        target_unit: 'Па',
        expr: 'rho * g * h',
        vars: [
          { id: 'rho', symbol: '\\rho', name: 'Плотность жидкости', unit: 'кг/м³', default: 1000, min: 100, max: 14000, step: 50 },
          { id: 'g', symbol: 'g', name: 'Ускорение св. падения', unit: 'м/с²', default: 9.81, min: 1, max: 25, step: 0.01 },
          { id: 'h', symbol: 'h', name: 'Глубина погружения', unit: 'м', default: 5, min: 0.1, max: 50, step: 0.1 },
        ],
        plot_var: 'h',
      },
    },
    {
      match: (l, t) => /\bf_?\{?тр\}?=mu\*?n\b/.test(l) || /^mu\*?n$/.test(l) || /сила трения/.test(t),
      calc: {
        target: 'F_{\\text{тр}}',
        target_name: 'Сила трения скольжения',
        target_unit: 'Н',
        expr: 'mu * N',
        vars: [
          { id: 'mu', symbol: '\\mu', name: 'Коэффициент трения', unit: '', default: 0.3, min: 0.01, max: 1.2, step: 0.01 },
          { id: 'N', symbol: 'N', name: 'Сила реакции опоры', unit: 'Н', default: 50, min: 0, max: 500, step: 1 },
        ],
        plot_var: 'N',
      },
    },
    {
      match: (l, t) => (/e_?\{?.*кин.*\}?\+e_?\{?.*пот/.test(l) || /сохранени[ея]\s+(механическ\w*\s+)?энерг/.test(t)),
      calc: {
        target: 'E',
        target_name: 'Полная механическая энергия',
        target_unit: 'Дж',
        expr: 'm * v^2 / 2 + m * g * h',
        vars: [
          { id: 'm', symbol: 'm', name: 'Масса тела', unit: 'кг', default: 2, min: 0.1, max: 50, step: 0.1 },
          { id: 'v', symbol: 'v', name: 'Скорость', unit: 'м/с', default: 6, min: 0, max: 40, step: 0.5 },
          { id: 'h', symbol: 'h', name: 'Высота', unit: 'м', default: 4, min: 0, max: 50, step: 0.5 },
          { id: 'g', symbol: 'g', name: 'Ускорение св. падения', unit: 'м/с²', default: 9.81, min: 1, max: 25, step: 0.01 },
        ],
        plot_var: 'v',
      },
    },
    {
      match: (l, t) => /mv\^2\/2/.test(l) || /кинетическ/.test(t),
      calc: {
        target: 'E_{\\text{к}}',
        target_name: 'Кинетическая энергия',
        target_unit: 'Дж',
        expr: 'm * v^2 / 2',
        vars: [
          { id: 'm', symbol: 'm', name: 'Масса тела', unit: 'кг', default: 4, min: 0.1, max: 100, step: 0.1 },
          { id: 'v', symbol: 'v', name: 'Скорость', unit: 'м/с', default: 10, min: 0, max: 50, step: 0.5 },
        ],
        plot_var: 'v',
      },
    },
    {
      match: (l, t) => /\bmgh\b/.test(l) || /потенциальн\w*\s+энерг/.test(t),
      calc: {
        target: 'E_{\\text{п}}',
        target_name: 'Потенциальная энергия',
        target_unit: 'Дж',
        expr: 'm * g * h',
        vars: [
          { id: 'm', symbol: 'm', name: 'Масса тела', unit: 'кг', default: 3, min: 0.1, max: 100, step: 0.1 },
          { id: 'g', symbol: 'g', name: 'Ускорение св. падения', unit: 'м/с²', default: 9.81, min: 1, max: 25, step: 0.01 },
          { id: 'h', symbol: 'h', name: 'Высота', unit: 'м', default: 10, min: 0, max: 100, step: 0.5 },
        ],
        plot_var: 'h',
      },
    },
    {
      match: (l, t) => /cmdeltat/.test(l) || /количество теплоты/.test(t),
      calc: {
        target: 'Q',
        target_name: 'Количество теплоты',
        target_unit: 'Дж',
        expr: 'c * m * dT',
        vars: [
          { id: 'c', symbol: 'c', name: 'Удельная теплоёмкость', unit: 'Дж/(кг·К)', default: 4200, min: 100, max: 5000, step: 10 },
          { id: 'm', symbol: 'm', name: 'Масса вещества', unit: 'кг', default: 1.5, min: 0.1, max: 50, step: 0.1 },
          { id: 'dT', symbol: '\\Delta T', name: 'Изменение температуры', unit: 'К', default: 20, min: -50, max: 100, step: 1 },
        ],
        plot_var: 'dT',
      },
    },
    {
      match: (l, t) => /pv=nurt/.test(l) || /менделеев|клапейрон|идеального газа/.test(t),
      calc: {
        target: 'p',
        target_name: 'Давление идеального газа',
        target_unit: 'Па',
        expr: 'nu * R * T / V',
        vars: [
          { id: 'nu', symbol: '\\nu', name: 'Количество вещества', unit: 'моль', default: 1, min: 0.1, max: 20, step: 0.1 },
          { id: 'R', symbol: 'R', name: 'Газовая постоянная', unit: 'Дж/(моль·К)', default: 8.314, min: 8.31, max: 8.32, step: 0.001 },
          { id: 'T', symbol: 'T', name: 'Температура', unit: 'К', default: 300, min: 100, max: 1000, step: 5 },
          { id: 'V', symbol: 'V', name: 'Объём', unit: 'м³', default: 0.025, min: 0.005, max: 0.5, step: 0.005 },
        ],
        plot_var: 'V',
      },
    },
    {
      match: (l, t) => /2pisqrt\(l\/g\)/.test(l) || /математическ\w*\s+маятник/.test(t),
      calc: {
        target: 'T',
        target_name: 'Период колебаний маятника',
        target_unit: 'с',
        expr: '2 * pi * sqrt(l / g)',
        vars: [
          { id: 'l', symbol: 'l', name: 'Длина нити', unit: 'м', default: 1, min: 0.1, max: 10, step: 0.05 },
          { id: 'g', symbol: 'g', name: 'Ускорение св. падения', unit: 'м/с²', default: 9.81, min: 1, max: 25, step: 0.01 },
        ],
        plot_var: 'l',
      },
    },
    {
      match: (l, t) => /fscosalpha/.test(l) || /механическ\w*\s+работ/.test(t),
      calc: {
        target: 'A',
        target_name: 'Механическая работа',
        target_unit: 'Дж',
        expr: 'F * s * cosd(alpha)',
        vars: [
          { id: 'F', symbol: 'F', name: 'Сила', unit: 'Н', default: 25, min: 0, max: 200, step: 1 },
          { id: 's', symbol: 's', name: 'Перемещение', unit: 'м', default: 10, min: 0, max: 100, step: 0.5 },
          { id: 'alpha', symbol: '\\alpha', name: 'Угол между силой и перемещением', unit: '°', default: 30, min: 0, max: 180, step: 1 },
        ],
        plot_var: 'alpha',
      },
    },
    {
      match: (l, t) => /eta=.*100/.test(l) || /\bкпд\b/.test(t),
      calc: {
        target: '\\eta',
        target_name: 'КПД',
        target_unit: '%',
        expr: 'A_pol / A_zatr * 100',
        vars: [
          { id: 'A_pol', symbol: 'A_{\\text{пол}}', name: 'Полезная работа', unit: 'Дж', default: 400, min: 0, max: 1000, step: 10 },
          { id: 'A_zatr', symbol: 'A_{\\text{затр}}', name: 'Затраченная работа', unit: 'Дж', default: 500, min: 10, max: 1000, step: 10 },
        ],
        plot_var: 'A_pol',
      },
    },
    {
      match: (l, t) => /kq_?1q_?2\/r\^2/.test(l) || /закон кулона/.test(t),
      calc: {
        target: 'F',
        target_name: 'Сила Кулона',
        target_unit: 'Н',
        expr: 'k * abs(q1 * q2) / r^2',
        vars: [
          { id: 'k', symbol: 'k', name: 'Постоянная Кулона', unit: 'Н·м²/Кл²', default: 9e9, min: 9e9, max: 9e9, step: 1 },
          { id: 'q1', symbol: 'q_1', name: 'Заряд 1', unit: 'Кл', default: 1e-6, min: 0, max: 1e-5, step: 1e-7 },
          { id: 'q2', symbol: 'q_2', name: 'Заряд 2', unit: 'Кл', default: 2e-6, min: 0, max: 1e-5, step: 1e-7 },
          { id: 'r', symbol: 'r', name: 'Расстояние', unit: 'м', default: 0.3, min: 0.05, max: 2, step: 0.01 },
        ],
        plot_var: 'r',
      },
    },
    {
      match: (l, t) => /gm_?1m_?2\/r\^2/.test(l) || /всемирного тяготения/.test(t),
      calc: {
        target: 'F',
        target_name: 'Сила тяготения',
        target_unit: 'Н',
        expr: 'G * m1 * m2 / r^2',
        vars: [
          { id: 'G', symbol: 'G', name: 'Гравитационная постоянная', unit: 'Н·м²/кг²', default: 6.674e-11, min: 6.674e-11, max: 6.674e-11, step: 1e-14 },
          { id: 'm1', symbol: 'm_1', name: 'Масса 1', unit: 'кг', default: 1000, min: 1, max: 100000, step: 10 },
          { id: 'm2', symbol: 'm_2', name: 'Масса 2', unit: 'кг', default: 1000, min: 1, max: 100000, step: 10 },
          { id: 'r', symbol: 'r', name: 'Расстояние', unit: 'м', default: 10, min: 1, max: 100, step: 0.5 },
        ],
        plot_var: 'r',
      },
    },
    {
      match: (l, t) => /rhogv/.test(l) || /сила архимеда/.test(t),
      calc: {
        target: 'F_A',
        target_name: 'Сила Архимеда',
        target_unit: 'Н',
        expr: 'rho * g * V',
        vars: [
          { id: 'rho', symbol: '\\rho', name: 'Плотность жидкости', unit: 'кг/м³', default: 1000, min: 100, max: 14000, step: 50 },
          { id: 'g', symbol: 'g', name: 'Ускорение св. падения', unit: 'м/с²', default: 9.81, min: 1, max: 25, step: 0.01 },
          { id: 'V', symbol: 'V', name: 'Объём погружённой части', unit: 'м³', default: 0.02, min: 0.001, max: 1, step: 0.005 },
        ],
        plot_var: 'V',
      },
    },
    {
      match: (l, t) => /e=mc\^2/.test(l) || /энергия покоя|эйнштейн/.test(t),
      calc: {
        target: 'E',
        target_name: 'Энергия покоя',
        target_unit: 'Дж',
        expr: 'm * c^2',
        vars: [
          { id: 'm', symbol: 'm', name: 'Масса', unit: 'кг', default: 0.001, min: 0, max: 1, step: 0.001 },
          { id: 'c', symbol: 'c', name: 'Скорость света', unit: 'м/с', default: 3e8, min: 3e8, max: 3e8, step: 1 },
        ],
        plot_var: 'm',
      },
    },
    {
      match: (l, t) => /\bpir\^2\b/.test(l) || /площадь круга/.test(t),
      calc: {
        target: 'S',
        target_name: 'Площадь круга',
        target_unit: 'м²',
        expr: 'pi * r^2',
        vars: [
          { id: 'r', symbol: 'r', name: 'Радиус', unit: 'м', default: 5, min: 0.1, max: 50, step: 0.1 },
        ],
        plot_var: 'r',
      },
    },
    {
      match: (l, t) => /\b2pir\b/.test(l) || /длина окружности/.test(t),
      calc: {
        target: 'L',
        target_name: 'Длина окружности',
        target_unit: 'м',
        expr: '2 * pi * r',
        vars: [
          { id: 'r', symbol: 'r', name: 'Радиус', unit: 'м', default: 5, min: 0.1, max: 50, step: 0.1 },
        ],
        plot_var: 'r',
      },
    },
    {
      match: (l, t) => /b\^2-4ac/.test(l) || /дискриминант/.test(t),
      calc: {
        target: 'D',
        target_name: 'Дискриминант',
        target_unit: '',
        expr: 'b^2 - 4 * a * c',
        vars: [
          { id: 'a', symbol: 'a', name: 'Коэффициент a', unit: '', default: 1, min: -10, max: 10, step: 0.5 },
          { id: 'b', symbol: 'b', name: 'Коэффициент b', unit: '', default: 5, min: -20, max: 20, step: 0.5 },
          { id: 'c', symbol: 'c', name: 'Свободный член c', unit: '', default: 4, min: -20, max: 20, step: 0.5 },
        ],
        plot_var: 'b',
      },
    },
    {
      match: (l, t) => /p=ui/.test(l) || /мощность электрического тока/.test(t),
      calc: {
        target: 'P',
        target_name: 'Мощность тока',
        target_unit: 'Вт',
        expr: 'U * I',
        vars: [
          { id: 'U', symbol: 'U', name: 'Напряжение', unit: 'В', default: 220, min: 0, max: 240, step: 1 },
          { id: 'I', symbol: 'I', name: 'Сила тока', unit: 'А', default: 2, min: 0, max: 20, step: 0.1 },
        ],
        plot_var: 'I',
      },
    },
    {
      match: (l, t) => /i\^2rt/.test(l) || /джоуля.*ленца/.test(t),
      calc: {
        target: 'Q',
        target_name: 'Теплота тока',
        target_unit: 'Дж',
        expr: 'I^2 * R * t',
        vars: [
          { id: 'I', symbol: 'I', name: 'Сила тока', unit: 'А', default: 2, min: 0, max: 20, step: 0.1 },
          { id: 'R', symbol: 'R', name: 'Сопротивление', unit: 'Ом', default: 10, min: 0.5, max: 100, step: 0.5 },
          { id: 't', symbol: 't', name: 'Время', unit: 'с', default: 60, min: 1, max: 600, step: 1 },
        ],
        plot_var: 'I',
      },
    },
  ];

  function normalizeForCatalog(latex) {
    return String(latex || '')
      .toLowerCase()
      .replace(/\\[dt]?frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
      .replace(/\\text\{[^{}]*\}/g, (m) => m.slice(6, -1))
      .replace(/\\mathrm\{([^{}]+)\}/g, '$1')
      .replace(/\\cdot|\\times|\\left|\\right|\\,|\\;|\\!/g, '')
      .replace(/\\/g, '')
      .replace(/\s+/g, '');
  }

  function extractBraceGroup(str, startIdx) {
    if (str[startIdx] !== '{') return null;
    let depth = 0;
    for (let i = startIdx; i < str.length; i++) {
      if (str[i] === '{') depth++;
      else if (str[i] === '}') {
        depth--;
        if (depth === 0) {
          return { content: str.slice(startIdx + 1, i), end: i + 1 };
        }
      }
    }
    return null;
  }

  function replaceLatexCommands(s) {
    let out = String(s || '')
      .replace(/\\[dt]frac\s*\{/g, '\\frac{')
      .replace(/\\frac\s*\{/g, '\\frac{')
      .replace(/\\sqrt\s*\{/g, '\\sqrt{');
    for (let pass = 0; pass < 6; pass++) {
      const fi = out.indexOf('\\frac{');
      if (fi === -1) break;
      const g1 = extractBraceGroup(out, fi + 5);
      if (!g1) break;
      let nextIdx = g1.end;
      while (nextIdx < out.length && /\s/.test(out[nextIdx])) nextIdx++;
      const g2 = extractBraceGroup(out, nextIdx);
      if (!g2) break;
      out = out.slice(0, fi) + `((${g1.content})/(${g2.content}))` + out.slice(g2.end);
    }
    for (let pass = 0; pass < 6; pass++) {
      const si = out.indexOf('\\sqrt{');
      if (si === -1) break;
      const g1 = extractBraceGroup(out, si + 5);
      if (!g1) break;
      out = out.slice(0, si) + `sqrt(${g1.content})` + out.slice(g1.end);
    }
    return out;
  }

  function inferCalcFromLatex(latex, title = '') {
    let raw = String(latex || '').trim();
    if (!raw) return null;
    raw = raw.replace(/^\$+|\$+$/g, '').trim();
    if (/\\mathrm\{[A-Z][a-z]?_\d/.test(raw) && !raw.includes('=')) return null;

    let target = 'y';
    let rhs = raw;
    if (raw.includes('=')) {
      const parts = raw.split('=');
      if (parts.length !== 2) return null;
      const lhs = parts[0].trim();
      rhs = parts[1].trim();
      if (!rhs || /\\mathrm\{const\}|const/i.test(rhs)) return null;
      target = lhs || 'y';
    }

    let expr = replaceLatexCommands(rhs);
    const greekMap = {
      '\\alpha': 'alpha', '\\beta': 'beta', '\\gamma': 'gamma',
      '\\delta': 'delta', '\\Delta': 'Delta', '\\varepsilon': 'eps', '\\epsilon': 'eps',
      '\\eta': 'eta', '\\theta': 'theta', '\\lambda': 'lambda',
      '\\mu': 'mu', '\\nu': 'nu', '\\pi': 'pi', '\\rho': 'rho',
      '\\sigma': 'sigma', '\\tau': 'tau', '\\varphi': 'phi', '\\phi': 'phi',
      '\\omega': 'omega', '\\Omega': 'Omega',
    };

    expr = expr
      .replace(/\\Delta\s*([A-Za-z])/g, 'd$1')
      .replace(/\\cdot|\\times/g, ' * ')
      .replace(/\\left|\\right|\\,|\\;|\\!|\\quad/g, ' ')
      .replace(/\\(sin|cos|tan|ln|log|exp)\s*\\?([A-Za-z]+)/g, '$1($2)')
      .replace(/\\(sin|cos|tan|ln|log|exp)\s*\(/g, '$1(')
      .replace(/\|([^|]+)\|/g, 'abs($1)');

    Object.keys(greekMap).forEach((k) => {
      expr = expr.split(k).join(` ${greekMap[k]} `);
    });

    expr = expr
      .replace(/([A-Za-z])_\{([A-Za-z0-9]+)\}/g, '$1_$2')
      .replace(/([A-Za-z])_([A-Za-z0-9])/g, '$1$2')
      .replace(/\^\{([^{}]+)\}/g, '^($1)')
      .replace(/[{}]/g, '')
      .replace(/\\/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    // Insert explicit multiplication and split unknown multi-letter runs (e.g. "kx" -> "k * x", "at" -> "a * t")
    const knownFuncs = new Set(Object.keys(FUNCS));
    const knownNamedIds = new Set([...Object.values(greekMap), 'pi', 'e']);
    const rawToks = tokenize(expr);
    if (!rawToks || !rawToks.length) return null;

    const toks = [];
    for (let i = 0; i < rawToks.length; i++) {
      const t = rawToks[i];
      const nextIsParen = rawToks[i + 1] && rawToks[i + 1].type === '(';
      if (
        t.type === 'id' &&
        !nextIsParen &&
        !knownNamedIds.has(t.value) &&
        !t.value.includes('_') &&
        !/^[A-Za-z]\d+$/.test(t.value) &&
        !/^d[A-Za-z]$/.test(t.value) &&
        /^[A-Za-z]{2,4}$/.test(t.value)
      ) {
        for (const ch of t.value) {
          toks.push({ type: 'id', value: ch });
        }
      } else {
        toks.push(t);
      }
    }

    const expanded = [];
    for (let i = 0; i < toks.length; i++) {
      const cur = toks[i];
      if (i > 0) {
        const prev = toks[i - 1];
        const prevIsVal = prev.type === 'num' || prev.type === ')' || (prev.type === 'id' && !knownFuncs.has(prev.value));
        const curIsVal = cur.type === 'num' || cur.type === '(' || cur.type === 'id';
        if (prevIsVal && curIsVal && !(prev.type === 'id' && knownFuncs.has(prev.value) && cur.type === '(')) {
          expanded.push('*');
        }
      }
      expanded.push(cur.type === 'num' ? String(cur.value) : cur.value);
    }

    const finalExpr = expanded.join(' ');
    const varIds = [];
    const seen = new Set();
    toks.forEach((t, idx) => {
      if (t.type !== 'id') return;
      if (CONSTS[t.value] != null) return;
      if (knownFuncs.has(t.value) && toks[idx + 1] && toks[idx + 1].type === '(') return;
      if (!seen.has(t.value)) {
        seen.add(t.value);
        varIds.push(t.value);
      }
    });

    if (!varIds.length || varIds.length > 7) return null;

    const greekBack = {
      alpha: '\\alpha', beta: '\\beta', gamma: '\\gamma', delta: '\\delta',
      eps: '\\varepsilon', eta: '\\eta', theta: '\\theta', lambda: '\\lambda',
      mu: '\\mu', nu: '\\nu', rho: '\\rho', sigma: '\\sigma', tau: '\\tau',
      phi: '\\varphi', omega: '\\omega',
    };

    const env = {};
    const vars = varIds.map((id) => {
      const isG = id === 'g';
      const dval = isG ? 9.81 : 5;
      env[id] = dval;
      const sym = greekBack[id] || (id.startsWith('d') && id.length === 2 ? `\\Delta ${id[1]}` : id);
      return {
        id,
        symbol: sym,
        name: id === 'g' ? 'Ускорение св. падения' : `Параметр ${id}`,
        unit: id === 'g' ? 'м/с²' : '',
        default: dval,
        min: isG ? 1 : 0.1,
        max: isG ? 25 : 50,
        step: isG ? 0.01 : 0.5,
      };
    });

    const testVal = evaluateExpr(finalExpr, env);
    if (!Number.isFinite(testVal)) return null;

    return {
      target,
      target_name: title || 'Результат',
      target_unit: '',
      expr: finalExpr,
      vars,
      plot_var: vars[vars.length - 1].id,
      inferred: true,
    };
  }

  function validateCalcSpec(spec) {
    if (!spec || typeof spec !== 'object' || !spec.expr || !Array.isArray(spec.vars) || !spec.vars.length) {
      return null;
    }
    const env = {};
    const vars = [];
    for (const v of spec.vars) {
      if (!v || !v.id || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(v.id)) continue;
      const d = Number(v.default);
      const dval = Number.isFinite(d) ? d : 1;
      let vmin = Number(v.min);
      let vmax = Number(v.max);
      if (!Number.isFinite(vmin) || !Number.isFinite(vmax) || vmin > vmax) {
        const span = Math.max(Math.abs(dval) * 2, 10);
        vmin = dval >= 0 ? 0 : dval - span;
        vmax = dval + span;
      }
      let step = Number(v.step);
      if (!Number.isFinite(step) || step <= 0) {
        step = vmax > vmin ? (vmax - vmin) / 100 : 0.1;
      }
      env[v.id] = dval;
      vars.push({
        id: v.id,
        symbol: String(v.symbol || v.id),
        name: String(v.name || v.id),
        unit: String(v.unit || ''),
        default: dval,
        min: vmin,
        max: vmax,
        step,
      });
    }
    if (!vars.length) return null;
    if (!Number.isFinite(evaluateExpr(spec.expr, env))) return null;
    const plotVar = vars.some((v) => v.id === spec.plot_var) ? spec.plot_var : vars[vars.length - 1].id;
    return {
      target: String(spec.target || 'y'),
      target_name: String(spec.target_name || ''),
      target_unit: String(spec.target_unit || ''),
      expr: String(spec.expr),
      vars,
      plot_var: plotVar,
    };
  }

  function resolveCalcSpec(formulaObj) {
    if (!formulaObj) return null;
    if (formulaObj.calc) {
      const valid = validateCalcSpec(formulaObj.calc);
      if (valid) return valid;
    }
    const normLatex = normalizeForCatalog(formulaObj.latex);
    const normTitle = String(formulaObj.title || '').toLowerCase();
    for (const entry of BUILTIN_CATALOG) {
      if (entry.match(normLatex, normTitle)) {
        return validateCalcSpec(entry.calc);
      }
    }
    return inferCalcFromLatex(formulaObj.latex, formulaObj.title);
  }

  function formatResultNumber(val) {
    if (!Number.isFinite(val)) return 'Не определено';
    if (val === 0) return '0';
    const abs = Math.abs(val);
    if (abs >= 1e7 || abs < 1e-3) {
      const [mant, exp] = val.toExponential(3).split('e');
      const cleanMant = Number(mant).toString();
      const expNum = Number(exp);
      return `${cleanMant} × 10^${expNum}`;
    }
    const rounded = Number(val.toPrecision(6));
    return rounded.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
  }

  function formatAxisTick(val) {
    if (!Number.isFinite(val)) return '';
    if (val === 0) return '0';
    const abs = Math.abs(val);
    if (abs >= 1e5 || abs < 1e-2) return val.toExponential(1);
    return String(Number(val.toPrecision(3)));
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { evaluateExpr, resolveCalcSpec, inferCalcFromLatex, formatResultNumber };
  }

  if (typeof document === 'undefined') return;

  function renderMath(latex, fallbackText) {
    if (typeof window.katex !== 'undefined' && latex) {
      try {
        return window.katex.renderToString(latex, { throwOnError: false, displayMode: false, maxExpand: 100, maxSize: 20 });
      } catch (e) {}
    }
    const readable = String(fallbackText || latex || '')
      .replace(/\\[dt]?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
      .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
      .replace(/\\cdot|\\times/g, '·')
      .replace(/\\rho/g, 'ρ').replace(/\\mu/g, 'μ').replace(/\\alpha/g, 'α').replace(/\\pi/g, 'π')
      .replace(/\\Delta/g, 'Δ').replace(/\\eta/g, 'η').replace(/\\nu/g, 'ν').replace(/\\lambda/g, 'λ')
      .replace(/\\text\{([^{}]+)\}|\\mathrm\{([^{}]+)\}/g, '$1$2')
      .replace(/[{}]/g, '');
    return escapeHtml(readable);
  }

  function renderNoteMath(noteText) {
    const raw = String(noteText || '');
    if (!raw) return '';
    return raw.replace(/\$([^$\n]+?)\$/g, (_, expr) => renderMath(expr, expr));
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function initFormulaLabUi() {
    const overlay = document.getElementById('formula-lab-overlay');
    const titleEl = document.getElementById('formula-lab-title');
    const latexEl = document.getElementById('formula-lab-latex');
    const noteEl = document.getElementById('formula-lab-note');
    const resultValEl = document.getElementById('formula-lab-result-value');
    const resultSubEl = document.getElementById('formula-lab-result-sub');
    const varsEl = document.getElementById('formula-lab-vars');
    const axisBtnsEl = document.getElementById('formula-lab-axis-btns');
    const chartBox = document.getElementById('formula-lab-chart');
    const btnClose = document.getElementById('formula-lab-close-btn');
    const btnCancel = document.getElementById('formula-lab-cancel-btn');
    const btnReset = document.getElementById('formula-lab-reset-btn');
    const btnCopy = document.getElementById('formula-lab-copy-btn');

    if (!overlay) return;

    let activeFormula = null;
    let activeSpec = null;
    let values = {};
    let plotVarId = '';

    function closeModal() {
      overlay.classList.add('hidden');
    }

    function updateCalculationAndChart() {
      if (!activeSpec) return;
      const res = evaluateExpr(activeSpec.expr, values);
      const targetHtml = renderMath(activeSpec.target, activeSpec.target);
      const unitStr = activeSpec.target_unit ? ` ${escapeHtml(activeSpec.target_unit)}` : '';

      if (resultValEl) {
        resultValEl.innerHTML = `<span class="fl-target">${targetHtml}</span> = <strong>${escapeHtml(formatResultNumber(res))}</strong>${unitStr}`;
      }
      if (resultSubEl) {
        const parts = activeSpec.vars.map((v) => `${v.id} = ${formatAxisTick(values[v.id])}${v.unit ? ' ' + v.unit : ''}`);
        resultSubEl.textContent = `${activeSpec.target_name ? activeSpec.target_name + ' · ' : ''}${parts.join(', ')}`;
      }
      renderSvgChart(res);
    }

    function renderSvgChart(currentY) {
      if (!chartBox || !activeSpec) return;
      const pVar = activeSpec.vars.find((v) => v.id === plotVarId) || activeSpec.vars[0];
      if (!pVar || pVar.min === pVar.max) {
        chartBox.innerHTML = '<div class="fl-chart-empty">График недоступен для константы. Выберите другую переменную.</div>';
        return;
      }

      const curX = Number(values[pVar.id]);
      let xMin = pVar.min;
      let xMax = pVar.max;
      if (Number.isFinite(curX)) {
        if (curX < xMin) xMin = curX;
        if (curX > xMax) xMax = curX;
      }
      if (xMin === xMax) xMax = xMin + 1;

      const N = 120;
      const samples = [];
      const probeEnv = { ...values };

      for (let i = 0; i <= N; i++) {
        const x = xMin + ((xMax - xMin) * i) / N;
        probeEnv[pVar.id] = x;
        const y = evaluateExpr(activeSpec.expr, probeEnv);
        if (Number.isFinite(y)) {
          samples.push({ x, y });
        } else {
          samples.push(null);
        }
      }

      const validYs = samples.filter(Boolean).map((p) => p.y);
      if (!validYs.length) {
        chartBox.innerHTML = '<div class="fl-chart-empty">Не удалось построить график на выбранном интервале.</div>';
        return;
      }

      // Guard against poles/asymptotes blowing up Y scale (e.g. 1/R crossing R=0 or tan(90°))
      const sortedYs = [...validYs].sort((a, b) => a - b);
      const q10 = sortedYs[Math.floor(sortedYs.length * 0.05)];
      const q90 = sortedYs[Math.min(sortedYs.length - 1, Math.floor(sortedYs.length * 0.95))];
      const iqrSpan = Math.max(Math.abs(q90 - q10), Math.max(Math.abs(q10), Math.abs(q90)) * 1e-6, 1e-30);
      const clipLo = q10 - iqrSpan * 4;
      const clipHi = q90 + iqrSpan * 4;

      let yMin = Infinity;
      let yMax = -Infinity;
      const clipped = samples.map((pt) => {
        if (!pt || pt.y < clipLo || pt.y > clipHi) return null;
        if (pt.y < yMin) yMin = pt.y;
        if (pt.y > yMax) yMax = pt.y;
        return pt;
      });

      if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
        chartBox.innerHTML = '<div class="fl-chart-empty">Не удалось построить график на выбранном интервале.</div>';
        return;
      }

      const yScaleRef = Math.max(Math.abs(yMin), Math.abs(yMax));
      if (yMax - yMin <= yScaleRef * 1e-9) {
        const pad = yScaleRef > 0 ? yScaleRef * 0.2 : 1;
        yMin -= pad;
        yMax += pad;
      } else {
        const pad = (yMax - yMin) * 0.08;
        yMin -= pad;
        yMax += pad;
      }

      const W = 460;
      const H = 192;
      const padL = 66;
      const padR = 16;
      const padT = 14;
      const padB = 34;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      const sx = (x) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
      const sy = (y) => padT + (1 - (y - yMin) / (yMax - yMin)) * plotH;

      const paths = [];
      let seg = [];
      let prevPt = null;
      const maxJump = (yMax - yMin) * 0.65;
      for (const pt of clipped) {
        if (!pt || (prevPt && Math.abs(pt.y - prevPt.y) > maxJump)) {
          if (seg.length > 1) paths.push(seg);
          seg = pt ? [`${sx(pt.x).toFixed(1)},${sy(pt.y).toFixed(1)}`] : [];
        } else {
          seg.push(`${sx(pt.x).toFixed(1)},${sy(pt.y).toFixed(1)}`);
        }
        prevPt = pt;
      }
      if (seg.length > 1) paths.push(seg);

      const yMid = (yMin + yMax) / 2;
      const xMid = (xMin + xMax) / 2;

      let markerSvg = '';
      if (Number.isFinite(curX) && Number.isFinite(currentY) && currentY >= yMin && currentY <= yMax) {
        const mx = sx(curX).toFixed(1);
        const my = sy(currentY).toFixed(1);
        markerSvg = `
          <line x1="${mx}" y1="${padT}" x2="${mx}" y2="${H - padB}" stroke="#38bdf8" stroke-width="1" stroke-dasharray="3 3" opacity="0.65" />
          <line x1="${padL}" y1="${my}" x2="${W - padR}" y2="${my}" stroke="#38bdf8" stroke-width="1" stroke-dasharray="3 3" opacity="0.65" />
          <circle cx="${mx}" cy="${my}" r="4.5" fill="#38bdf8" stroke="#101018" stroke-width="2" />
        `;
      }

      const xLabel = `${pVar.name}${pVar.unit ? ', ' + pVar.unit : ''}`;
      const yUnit = activeSpec.target_unit ? `, ${activeSpec.target_unit}` : '';

      chartBox.innerHTML = `
        <svg class="fl-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="График зависимости">
          <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="rgba(255,255,255,0.09)" stroke-width="1" />
          <line x1="${padL}" y1="${(padT + plotH / 2).toFixed(1)}" x2="${W - padR}" y2="${(padT + plotH / 2).toFixed(1)}" stroke="rgba(255,255,255,0.09)" stroke-width="1" />
          <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
          ${paths.map((pts) => `<polyline fill="none" stroke="#6d4cff" stroke-width="2.2" points="${pts.join(' ')}" />`).join('')}
          ${markerSvg}
          <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="fl-axis-tick">${escapeHtml(formatAxisTick(yMax))}</text>
          <text x="${padL - 6}" y="${(padT + plotH / 2 + 4).toFixed(1)}" text-anchor="end" class="fl-axis-tick">${escapeHtml(formatAxisTick(yMid))}</text>
          <text x="${padL - 6}" y="${H - padB + 4}" text-anchor="end" class="fl-axis-tick">${escapeHtml(formatAxisTick(yMin))}</text>
          <text x="${padL}" y="${H - 16}" text-anchor="start" class="fl-axis-tick">${escapeHtml(formatAxisTick(xMin))}</text>
          <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 16}" text-anchor="middle" class="fl-axis-tick">${escapeHtml(formatAxisTick(xMid))}</text>
          <text x="${W - padR}" y="${H - 16}" text-anchor="end" class="fl-axis-tick">${escapeHtml(formatAxisTick(xMax))}</text>
          <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" class="fl-axis-label">${escapeHtml(xLabel)}${escapeHtml(yUnit ? '  |  ось Y: ' + activeSpec.target_unit : '')}</text>
        </svg>
      `;
    }

    function renderAxisButtons() {
      if (!axisBtnsEl || !activeSpec) return;
      const movable = activeSpec.vars.filter((v) => v.min < v.max);
      if (movable.length <= 1) {
        axisBtnsEl.innerHTML = '';
        return;
      }
      axisBtnsEl.innerHTML = '<span class="fl-axis-caption">Ось X:</span>' + movable
        .map((v) => {
          const isAct = v.id === plotVarId ? ' active' : '';
          return `<button type="button" class="fl-axis-btn${isAct}" data-plot-var="${escapeHtml(v.id)}">${renderMath(v.symbol, v.id)}</button>`;
        })
        .join('');
      axisBtnsEl.querySelectorAll('[data-plot-var]').forEach((btn) => {
        btn.addEventListener('click', () => {
          plotVarId = btn.getAttribute('data-plot-var');
          renderAxisButtons();
          updateCalculationAndChart();
        });
      });
    }

    function renderVariables() {
      if (!varsEl || !activeSpec) return;
      varsEl.innerHTML = '';
      activeSpec.vars.forEach((v) => {
        const isConst = v.min === v.max;
        const row = document.createElement('div');
        row.className = 'fl-var-row';
        row.innerHTML = `
          <div class="fl-var-head">
            <span class="fl-var-name"><span class="fl-var-sym">${renderMath(v.symbol, v.id)}</span> ${escapeHtml(v.name)}</span>
            <div class="fl-var-input-wrap">
              <input type="number" class="fl-var-num" data-var-id="${escapeHtml(v.id)}" value="${values[v.id]}" step="any">
              ${v.unit ? `<span class="fl-var-unit">${escapeHtml(v.unit)}</span>` : ''}
            </div>
          </div>
          ${isConst ? '' : `<input type="range" class="fl-var-range" data-var-range="${escapeHtml(v.id)}" min="${v.min}" max="${v.max}" step="${v.step}" value="${values[v.id]}">`}
        `;
        const numInput = row.querySelector('.fl-var-num');
        const rangeInput = row.querySelector('.fl-var-range');
        if (rangeInput) {
          rangeInput.addEventListener('input', () => {
            const val = Number(rangeInput.value);
            if (!Number.isFinite(val)) return;
            values[v.id] = val;
            if (numInput) numInput.value = String(val);
            updateCalculationAndChart();
          });
        }
        if (numInput) {
          numInput.addEventListener('input', () => {
            const rawStr = String(numInput.value || '').trim();
            if (!rawStr || rawStr === '-' || rawStr === '.' || rawStr === '-.') return;
            const val = Number(rawStr);
            if (!Number.isFinite(val)) return;
            values[v.id] = val;
            if (rangeInput && val >= v.min && val <= v.max) {
              rangeInput.value = String(val);
            }
            updateCalculationAndChart();
          });
        }
        varsEl.appendChild(row);
      });
    }

    function open(formulaObj) {
      const spec = resolveCalcSpec(formulaObj);
      activeFormula = formulaObj || {};
      activeSpec = spec;

      if (titleEl) titleEl.textContent = activeFormula.title || (spec && spec.target_name) || 'Калькулятор формулы';
      if (latexEl) latexEl.innerHTML = renderMath(activeFormula.latex, activeFormula.latex || (spec && spec.expr) || '');
      if (noteEl) {
        const cleanNote = activeFormula.note ? String(activeFormula.note).trim() : '';
        noteEl.innerHTML = cleanNote ? renderNoteMath(escapeHtml(cleanNote)) : '';
        noteEl.hidden = !cleanNote;
      }

      if (btnReset) btnReset.hidden = !spec;
      if (btnCopy) btnCopy.hidden = !spec;

      if (!spec) {
        if (resultValEl) resultValEl.textContent = 'Формула не имеет числового выражения для расчёта.';
        if (resultSubEl) resultSubEl.textContent = '';
        if (varsEl) varsEl.innerHTML = '';
        if (axisBtnsEl) axisBtnsEl.innerHTML = '';
        if (chartBox) chartBox.innerHTML = '';
        overlay.classList.remove('hidden');
        return;
      }

      values = {};
      spec.vars.forEach((v) => { values[v.id] = v.default; });
      plotVarId = spec.plot_var;

      renderVariables();
      renderAxisButtons();
      updateCalculationAndChart();
      overlay.classList.remove('hidden');
    }

    if (btnClose) btnClose.addEventListener('click', closeModal);
    if (btnCancel) btnCancel.addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
        e.stopImmediatePropagation();
        closeModal();
      }
    });
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        if (!activeSpec) return;
        activeSpec.vars.forEach((v) => { values[v.id] = v.default; });
        renderVariables();
        updateCalculationAndChart();
      });
    }
    let copyResetTimer = null;
    if (btnCopy) {
      btnCopy.addEventListener('click', () => {
        if (!activeSpec) return;
        const res = evaluateExpr(activeSpec.expr, values);
        const args = activeSpec.vars.map((v) => `${v.id}=${values[v.id]}${v.unit ? ' ' + v.unit : ''}`).join(', ');
        const title = (activeFormula && activeFormula.title) || activeSpec.target_name || 'Расчёт';
        const line = `${title}: ${activeSpec.expr} = ${formatResultNumber(res)}${activeSpec.target_unit ? ' ' + activeSpec.target_unit : ''} (${args})`;
        const markCopied = () => {
          btnCopy.textContent = 'Скопировано';
          if (copyResetTimer) clearTimeout(copyResetTimer);
          copyResetTimer = setTimeout(() => { btnCopy.textContent = 'Скопировать расчёт'; }, 1400);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(line).then(markCopied).catch(() => {
            const ta = document.createElement('textarea');
            ta.value = line;
            ta.style.cssText = 'position:fixed;opacity:0;left:-9999px;';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (_) {}
            document.body.removeChild(ta);
            markCopied();
          });
        } else {
          const ta = document.createElement('textarea');
          ta.value = line;
          ta.style.cssText = 'position:fixed;opacity:0;left:-9999px;';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch (_) {}
          document.body.removeChild(ta);
          markCopied();
        }
      });
    }

    window.LecMorphFormulaLab = {
      open,
      canCalculate: (formulaObj) => Boolean(resolveCalcSpec(formulaObj)),
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFormulaLabUi);
  } else {
    initFormulaLabUi();
  }
})();
