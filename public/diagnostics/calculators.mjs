const positive = value => {
  const n = Number(value);
  if (String(value ?? '').trim() === '' || !Number.isFinite(n) || n <= 0) throw new RangeError('positive');
  return n;
};
const finite = n => {
  if (!Number.isFinite(n)) throw new RangeError('range');
  return n;
};

export function ohms({v, i, r}) {
  const entries = [v, i, r].map(x => String(x ?? '').trim() === '' ? null : positive(x));
  if (entries.filter(x => x !== null).length !== 2) throw new RangeError('two');
  let [voltage, current, resistance] = entries;
  if (voltage === null) voltage = finite(current * resistance);
  if (current === null) current = finite(voltage / resistance);
  if (resistance === null) resistance = finite(voltage / current);
  if ([voltage,current,resistance].some(x=>x<=0)) throw new RangeError('range');
  const power = finite(voltage * current);
  if (power <= 0) throw new RangeError('range');
  return { voltage, current, resistance, power };
}

export function divider(vin, r1, r2) {
  const v = positive(vin), a = positive(r1), b = positive(r2);
  return finite(v * (a >= b ? (b/a)/(1+b/a) : 1/(1+a/b)));
}

export function parallel(r1, r2) {
  const a = positive(r1), b = positive(r2);
  return finite(Math.min(a,b)/(1+Math.min(a,b)/Math.max(a,b)));
}

export function smd(code) {
  const s = String(code ?? '').trim().toUpperCase();
  if (/^\d{3,4}$/.test(s)) return finite(Number(s.slice(0,-1)) * 10 ** Number(s.slice(-1)));
  if (/^(?:\d{1,3}R\d{0,3}|R\d{1,3})$/.test(s)) return finite(Number(s.replace('R','.')));
  throw new RangeError('code');
}

export function capacitor(code) {
  const s = String(code ?? '').trim();
  if (!/^\d{3}$/.test(s) || Number(s[0]) === 0 || Number(s[2]) > 6) throw new RangeError('cap');
  return finite(Number(s.slice(0,2))*10**Number(s[2])); // conventional code, pF
}

const units = {
  voltage: [[1,'V'],[1e-3,'mV'],[1e-6,'µV']],
  current: [[1,'A'],[1e-3,'mA'],[1e-6,'µA']],
  resistance: [[1e6,'MΩ'],[1e3,'kΩ'],[1,'Ω'],[1e-3,'mΩ']],
  power: [[1e3,'kW'],[1,'W'],[1e-3,'mW'],[1e-6,'µW']]
};
export function formatValue(n, type) {
  const choices = units[type];
  const [factor,label] = choices.find(([x])=>Math.abs(n)>=x) || choices.at(-1);
  return `${Number((n/factor).toPrecision(6))} ${label}`;
}
function scaled(form, name) {
  const value = form.elements[name].value.trim();
  if (!value) return '';
  return finite(positive(value)*positive(form.elements[name+'Unit'].value));
}

if (typeof document !== 'undefined') {
  const lang = () => document.documentElement.lang === 'en' ? 'en' : 'ar';
  const messages = {
    positive:['أدخل أرقاماً موجبة صالحة.','Enter valid positive numbers.'],
    two:['أدخل قيمتين فقط واترك الثالثة فارغة.','Enter exactly two values and leave the third empty.'],
    range:['القيم خارج نطاق الحساب.','Values are outside the calculation range.'],
    code:['أدخل رمز مقاومة من 3 أو 4 أرقام، أو رمز R مثل 4R7. لا يدعم EIA-96.','Enter a 3- or 4-digit resistor code or an R code such as 4R7. EIA-96 is not supported.'],
    cap:['أدخل رمز مكثف تقليدياً من 3 أرقام، مثل 104.','Enter a conventional 3-digit capacitor code, such as 104.']
  };
  for (const form of document.querySelectorAll('form[data-calculator]')) {
    const output = form.querySelector('output');
    const setResult = text => {output.textContent=text;output.classList.remove('calcError');};
    form.addEventListener('reset',()=>setResult('—'));
    form.addEventListener('input',()=>setResult('—'));
    form.addEventListener('submit',event=>{
      event.preventDefault();
      try {
        const f = name=>form.elements[name].value;
        switch(form.dataset.calculator) {
          case 'ohms': {
            const x = ohms({v:scaled(form,'v'),i:scaled(form,'i'),r:scaled(form,'r')});
            setResult(`V = ${formatValue(x.voltage,'voltage')} · I = ${formatValue(x.current,'current')} · R = ${formatValue(x.resistance,'resistance')} · P = ${formatValue(x.power,'power')}`); break;
          }
          case 'divider': setResult('Vout = '+formatValue(divider(f('vin'),f('r1'),f('r2')),'voltage')); break;
          case 'parallel': setResult('R = '+formatValue(parallel(f('r1'),f('r2')),'resistance')); break;
          case 'smd': setResult('R = '+formatValue(smd(f('code')),'resistance')); break;
          case 'capacitor': {
            const pf=capacitor(f('code'));
            setResult(`${pf} pF = ${Number((pf/1000).toPrecision(6))} nF = ${Number((pf/1e6).toPrecision(6))} µF`);
            break;
          }
        }
      } catch(e) {
        output.textContent=(messages[e.message]||messages.range)[lang()==='en'?1:0];
        output.classList.add('calcError');
      }
    });
  }
}
