'use strict';
const $ = s => document.querySelector(s);
const el = (tag, at = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
  e.append(...filhos.filter(f => f != null)); return e;
};
const reais = v => (Math.abs(v) < .005 ? 0 : v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const curto0 = v => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
const curto = v => v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : v.toLocaleString('pt-BR');
const dataBR = (d, o) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', o);
const nomeMes = m => { const s = dataBR(m + '-01', { month: 'long' }); return s[0].toUpperCase() + s.slice(1) + ' de ' + m.slice(0, 4); };
const somaMes = (m, n) => { const [a, b] = m.split('-').map(Number), d = new Date(Date.UTC(a, b - 1 + n, 1)); return d.toISOString().slice(0, 7); };
let agI = 0, pessoa = '', E = null, mes = null, editandoLimite = false, dia = '';

// Sessão: guardada só neste aparelho e renovada sozinha.
let sessao = JSON.parse(localStorage.getItem('sessao') || 'null'), renovando = null;
const guardar = s => { sessao = s && { a: s.access_token, r: s.refresh_token, ate: Date.now() + (s.expires_in - 60) * 1000 }; s ? localStorage.setItem('sessao', JSON.stringify(sessao)) : localStorage.removeItem('sessao'); };
async function auth(caminho, corpo, cab = {}) {
  const r = await fetch(CFG.auth + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.chave, ...cab }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error_code || 'erro'), { status: r.status }); return j;
}
const renovar = () => renovando ??= auth('token?grant_type=refresh_token', { refresh_token: sessao.r }).then(guardar)
  .catch(e => { if (e.status >= 400 && e.status < 500 && e.status !== 429) { guardar(null); porta(); } throw new Error('Entre de novo.'); }).finally(() => { renovando = null; });
async function api(acao, corpo = {}, livre = false) {
  if (!livre && !sessao) throw new Error('Entre de novo.');
  if (!livre && Date.now() > sessao.ate) await renovar();
  const r = await fetch(CFG.api + acao, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(livre ? {} : { Authorization: 'Bearer ' + sessao.a }) }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !livre) { guardar(null); porta(); }
  if (!r.ok) throw Object.assign(new Error(j.erro || 'Sem resposta. Tente de novo.'), { conhecido: true }); return j;
}
const meu = x => !pessoa || x.membro === pessoa;
const avisar = t => { const x = $('#toast'); x.textContent = t; x.classList.add('on'); clearTimeout(avisar.t); avisar.t = setTimeout(() => x.classList.remove('on'), 3500); };
const limpa = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const somar = (l, tipo) => l.reduce((s, t) => s + (t.tipo === tipo ? t.valor : 0), 0);
// Parcelas e agendamentos com data futura ainda não são gasto.
const doMes = m => E.lancamentos.filter(t => meu(t) && t.data.startsWith(m) && t.data <= E.hoje);

function quando(iso) {
  if (!iso) return '';
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 2) return 'agora'; if (min < 60) return `há ${min} min`; if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return 'em ' + new Date(iso).toLocaleDateString('pt-BR');
}
function mostrar(novo) {
  E = novo; $('#entrada').hidden = true; $('#topo').hidden = false; $('#vazio').hidden = E.configurado;
  if (!mes || (mes === dia.slice(0, 7) && dia !== E.hoje)) mes = E.hoje.slice(0, 7);
  dia = E.hoje;
  const datas = Object.values(E.bancos).map(b => b.atualizado).filter(Boolean).sort();
  $('#sinc').textContent = E.sincronizando ? 'Buscando nos bancos…' : datas.length ? `Bancos atualizados ${quando(datas[0])}` : E.configurado ? 'Aguardando os bancos' : 'Nenhum banco conectado';
  $('#atualizar').disabled = E.sincronizando || !E.configurado;
  const avisos = [];
  for (const [n, b] of Object.entries(E.bancos)) {
    if (b.erro) avisos.push(`${n}: ${b.erro}`);
    const d = b.vence ? Math.ceil((new Date(b.vence) - Date.now()) / 864e5) : 99;
    if (!b.erro && d <= 15) avisos.push(`${n}: a autorização vence em ${Math.max(d, 0)} dias. Renove no Meu Pluggy.`);
  }
  $('#avisos').replaceChildren(...avisos.map(a => el('p', {}, a)));
  $('#painel').hidden = !E.configurado;
  if (E.configurado) desenhar();
}
function desenhar() {
  const atual = mes === E.hoje.slice(0, 7), L = doMes(mes), entrou = somar(L, 'receita'), gastou = somar(L, 'despesa');
  $('#mes').textContent = nomeMes(mes);
  const gente = [...new Set(E.contas.map(c => c.membro))]; $('#pessoas').hidden = gente.length < 2;
  $('#pessoas').replaceChildren(...['', ...gente].map(p => { const b = el('button', { onclick: () => { pessoa = p; desenhar(); } }, el('b', {}, p || 'Casa toda')); b.setAttribute('aria-pressed', pessoa === p); return b; }));
  const primeiro = E.lancamentos.at(-1)?.data.slice(0, 7) || mes;
  $('#ant').disabled = mes <= primeiro; $('#prox').disabled = atual;

  const saldo = E.contas.filter(c => meu(c) && c.type === 'BANK').reduce((s, c) => s + c.balance, 0);
  const ant = somaMes(mes, -1), corte = atual ? ant + E.hoje.slice(7) : ant + '-31';
  const antes = somar(E.lancamentos.filter(t => meu(t) && t.data.startsWith(ant) && t.data <= corte), 'despesa');
  const dif = gastou - antes;
  const compara = antes > 0 ? `${reais(Math.abs(dif))} a ${dif > 0 ? 'mais' : 'menos'} que ${atual ? 'no mesmo dia do mês passado' : 'no mês anterior'}` : '';
  const hojeG = somar(E.lancamentos.filter(t => meu(t) && t.data === E.hoje), 'despesa');
  const card = (cls, r, v, ...sub) => el('div', { className: cls }, el('p', { className: 'rot' }, r), el('p', { className: 'num' }, v), ...sub);
  const sub = t => el('p', { className: 'sub' }, t);
  $('#resumo').replaceChildren(
    card('tem', 'Você tem agora', reais(saldo), sub(`Gasto de hoje: ${reais(hojeG)}`)),
    card('', 'Entrou', reais(entrou)), card('', 'Gastou', reais(gastou), compara && sub(compara)),
    card('', entrou - gastou < 0 ? 'Faltou' : 'Sobrou', reais(Math.abs(entrou - gastou))), limite(gastou));

  const porBanco = Map.groupBy(E.contas.filter(meu), c => c.banco);
  $('#contas').replaceChildren(...[...porBanco].map(([b, cs]) => el('div', { className: 'conta' }, el('b', {}, b), ...cs.flatMap(c => c.type === 'BANK'
    ? [el('div', {}, el('span', {}, c.subtype === 'SAVINGS_ACCOUNT' ? 'Poupança' : 'Conta'), el('span', {}, reais(c.balance)))]
    : [el('div', {}, el('span', {}, 'Cartão, limite usado'), el('span', {}, reais(c.balance))),
      c.livre != null && el('div', { className: 'sub' }, el('span', {}, 'Limite livre'), el('span', {}, reais(c.livre))),
      c.vencimento && el('div', { className: 'sub' }, el('span', {}, 'Vencimento da fatura'), el('span', {}, dataBR(c.vencimento.slice(0, 10), { day: '2-digit', month: '2-digit' })))].filter(Boolean)))));
  meses(); parcelas(); agenda(); assinaturas(); filtros(); gastos(L); lista();
}
function limite(gastou) {
  const c = el('div', { className: 'meta' }, el('p', { className: 'rot' }, 'Limite de gasto do mês'));
  if (editandoLimite) {
    const i = el('input', { type: 'number', min: 0, step: 50, value: E.limite || '', placeholder: 'Ex.: 3000' }); i.setAttribute('aria-label', 'Limite em reais');
    c.append(el('form', { className: 'lim', onsubmit: async e => { e.preventDefault(); editandoLimite = false; mostrar(await api('limite', { limite: i.value })); } }, i, el('button', { className: 'pri' }, 'Salvar')));
    setTimeout(() => i.focus()); return c;
  }
  const editar = t => el('button', { className: 'link', onclick: () => { editandoLimite = true; desenhar(); } }, t);
  if (!E.limite) { c.append(el('p', { className: 'sub' }, 'Sem limite definido. '), editar('Definir limite')); return c; }
  const f = gastou / E.limite, i = el('i'); i.style.width = Math.max(0, Math.min(f, 1)) * 100 + '%';
  c.append(el('p', { className: 'num' }, reais(E.limite)), el('div', { className: 'barra' }, i),
    el('p', { className: 'sub' }, f > 1 ? `Passou ${reais(gastou - E.limite)}. ` : `${Math.round(f * 100)}% usado, restam ${reais(E.limite - gastou)}. `, editar('Mudar')));
  return c;
}
function meses() {
  const ms = Array.from({ length: 12 }, (_, i) => somaMes(E.hoje.slice(0, 7), i - 11));
  const D = ms.map(m => { const l = doMes(m); return { m, e: somar(l, 'receita'), g: Math.max(0, somar(l, 'despesa')) }; });
  const W = 760, H = 270, x0 = 56, y0 = 236, topo = 12, max = Math.max(...D.flatMap(d => [d.e, d.g]), 100);
  const bruto = max / 4, p = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= bruto), n = Math.ceil(max / passo);
  const y = v => y0 - v / (passo * n) * (y0 - topo), larg = (W - x0) / 12, bw = 17;
  const s = (t, a, txt) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Entradas e gastos dos últimos 12 meses' });
  for (let i = 0; i <= n; i++) svg.append(s('line', { x1: x0, x2: W, y1: y(i * passo), y2: y(i * passo), class: 'grade' }), s('text', { x: x0 - 8, y: y(i * passo) + 4, 'text-anchor': 'end' }, curto(i * passo)));
  const barra = (x, v, c) => { const a = y(v), r = Math.min(4, y0 - a); return s('path', { class: c, d: `M${x} ${y0}V${a + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0}z` }); };
  D.forEach((d, i) => {
    const x = x0 + i * larg, meio = x + larg / 2;
    if (d.e > 0) svg.append(barra(meio - bw - 1, d.e, 'gin')); if (d.g > 0) svg.append(barra(meio + 1, d.g, 'gout'));
    svg.append(s('text', { x: meio, y: y0 + 20, 'text-anchor': 'middle', class: d.m === mes ? 'sel' : '' }, dataBR(d.m + '-01', { month: 'short' }).replace('.', '')));
    const txt = `${nomeMes(d.m)}\nEntrou ${reais(d.e)}\nGastou ${reais(d.g)}`;
    const a = s('rect', { x, y: 0, width: larg, height: H, class: 'alvo', tabindex: 0, role: 'button', 'aria-label': txt });
    const ir = () => { mes = d.m; $('#dica').hidden = true; desenhar(); };
    const dica = (px, py) => { const t = $('#dica'); t.textContent = txt; t.hidden = false; t.style.left = Math.min(px + 14, innerWidth - t.offsetWidth - 8) + 'px'; t.style.top = Math.max(8, py - t.offsetHeight - 10) + 'px'; };
    a.addEventListener('pointermove', e => dica(e.clientX, e.clientY)); a.addEventListener('pointerleave', () => { $('#dica').hidden = true; });
    a.addEventListener('focus', () => { const r = a.getBoundingClientRect(); dica(r.left, r.top + 60); }); a.addEventListener('blur', () => { $('#dica').hidden = true; });
    a.addEventListener('click', ir); a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } });
    svg.append(a);
  });
  $('#grafMeses').replaceChildren(svg);
  const lin = (t, ...c) => el('tr', {}, ...c.map(x => el(t, {}, x)));
  $('#tabMeses').replaceChildren(el('table', {}, lin('th', 'Mês', 'Entrou', 'Gastou', 'Diferença'), ...D.toReversed().map(d => lin('td', nomeMes(d.m), reais(d.e), reais(d.g), reais(d.e - d.g)))));
}
const mesCurto = m => dataBR(m + '-01', { month: 'short', year: '2-digit' }).replace('.', '').replace(' de ', '/');
const tabela = (cab, linhas) => { const lin = (t, c) => el('tr', {}, ...c.map(x => el(t, {}, x))); return el('div', { className: 'rola' }, el('table', {}, lin('th', cab), ...linhas.map(l => lin('td', l)))); };
const grupoTit = (a, b) => el('p', { className: 'grupo' }, el('b', {}, a), el('span', {}, b));
// O que se paga ao pai é um cartão à parte, mesmo saindo por Pix.
const fonte = t => t.cat === 'Cartão do pai' ? t.cat : (t.cartao ? 'Cartão ' : 'Conta ') + t.banco;

function agenda() {
  const P = E.previsao; $('#agenda').hidden = $('#cxProx').hidden = !P.some(p => p.itens.length); if ($('#agenda').hidden) return;
  agI = Math.min(Math.max(agI, 0), P.length - 1);
  const { mes: m, itens } = P[agI]; $('#agMes').textContent = nomeMes(m); $('#agAnt').disabled = !agI; $('#agProx').disabled = agI === P.length - 1;
  const soma = (l, f) => l.reduce((s, i) => s + f(i), 0);
  const lado = (tipo, titulo, txt) => {
    const l = itens.filter(i => i.tipo === tipo), resta = soma(l, i => i.estado === 'ok' ? 0 : Math.max(0, i.valor - i.feito));
    return [grupoTit(titulo, resta ? 'faltam ' + reais(resta) : 'tudo certo'), ...l.map(i => el('div', { className: 'item ' + i.estado },
      el('span', { className: 'dt' }, dataBR(i.data, { day: '2-digit', month: '2-digit' })), el('div', {}, el('p', {}, i.nome), el('p', { className: 'sub' }, txt[i.estado](i))),
      el('span', { className: 'v' }, (i.estimado && i.estado !== 'ok' ? 'cerca de ' : '') + reais(i.estado === 'ok' ? i.feito : i.valor))))];
  };
  $('#agContas').replaceChildren(...lado('conta', 'Você paga', { ok: i => i.cartao ? 'Total já pago no mês. Confira no app se a fatura fechou' : '✓ Pago', parte: i => `Pago ${reais(i.feito)} até agora`, falta: () => '! Passou do dia e não achei o pagamento', espera: () => 'A pagar' }));
  $('#agRendas').replaceChildren(...lado('renda', 'Você recebe', { ok: () => '✓ Recebido', parte: i => `Chegou ${reais(i.feito)} até agora`, falta: () => '! Passou do dia e ainda não chegou', espera: () => 'A receber' }));
  const conta = x => { const c = soma(x.filter(i => i.tipo === 'conta'), i => i.valor), r = soma(x.filter(i => i.tipo === 'renda' && !i.incerto), i => i.valor), t = soma(x.filter(i => i.incerto), i => i.valor); return { c, r, t }; };
  const { c, r, t } = conta(itens), so = v => (v < 0 ? 'faltam ' : 'sobram ') + reais(Math.abs(v));
  $('#agSaldo').textContent = `Pelo previsto do mês, ${so(r + t - c)}${t ? `. Sem contar o que é incerto (${itens.filter(i => i.incerto).map(i => i.nome).join(', ')}), ${so(r - c)}` : ''}.`;
  $('#comp').replaceChildren(tabela(['Mês', 'Clientes', 'Felipe', 'Contas', 'Resultado'], P.slice(1).map(p => { const k = conta(p.itens); return [mesCurto(p.mes), curto0(k.r), curto0(k.t), curto0(k.c), (k.r + k.t < k.c ? '− ' : '') + curto0(Math.abs(k.r + k.t - k.c))]; })),
    el('p', { className: 'sub' }, 'Só o que já está combinado. Gastos por Pix do dia a dia não entram, e contrato que acaba sai da conta.'));
}
function parcelas() {
  const P = E.parcelas.filter(p => p.resta > 0); $('#aPagar').hidden = !P.length;
  $('#parc').replaceChildren(...[...Map.groupBy(P, p => p.grupo)].map(([g, ps]) => el('div', {}, grupoTit(g, 'faltam ' + reais(ps.reduce((s, p) => s + p.resta, 0))), ...ps.map(p => {
    const i = el('i'); i.style.width = p.pagas / p.vezes * 100 + '%';
    return el('div', { className: 'parc' }, el('div', {}, el('span', {}, p.nome), el('span', {}, reais(p.resta))), el('div', { className: 'barra' }, i),
      el('p', { className: 'sub' }, `${p.pagas} de ${p.vezes} pagas, ${reais(p.valor)} por mês, acaba em ${mesCurto(p.fim)}`));
  }))));
}
function assinaturas() {
  const A = E.assinaturas; $('#cxAss').hidden = !A.length;
  $('#totAss').textContent = reais(A.reduce((s, a) => s + (a.ativa ? a.valor : 0), 0)) + ' por mês';
  $('#ass').replaceChildren(...A.map(a => el('div', { className: 'item' + (a.ativa ? '' : ' ok') }, el('span', { className: 'dt' }, a.ativa ? 'dia ' + Number(a.ultima.slice(8)) : ''),
    el('div', {}, el('p', {}, a.nome), el('p', { className: 'sub neutro' }, !a.ultima ? 'Não achei cobrança nos seus cartões' : a.ativa ? `Cartão ${a.banco}${a.fim ? ', conta até ' + mesCurto(a.fim) : ''}` : 'Sem cobrança nos seus cartões desde ' + dataBR(a.ultima, { day: '2-digit', month: '2-digit' }))),
    el('span', { className: 'v' }, reais(a.valor)))));
}
function gastos(L) {
  const D = L.filter(t => t.tipo === 'despesa'), F = new Map(), escolhida = $('#fBanco').value;
  for (const t of D) F.set(fonte(t), (F.get(fonte(t)) || 0) + t.valor);
  const muda = v => { $('#fBanco').value = v; gastos(L); lista(); };
  const chip = (nome, valor, v) => { const b = el('button', { onclick: () => muda(v) }, el('span', {}, nome), el('b', {}, reais(valor))); b.setAttribute('aria-pressed', escolhida === v); return b; };
  const ordem = [...F].sort((a, b) => a[0].startsWith('Conta') - b[0].startsWith('Conta') || b[1] - a[1]);
  if (escolhida && !F.has(escolhida)) ordem.push([escolhida, 0]);
  $('#fontes').replaceChildren(chip('Tudo', somar(D, 'despesa'), ''), ...ordem.map(([n, v]) => chip(n, v, n)));
  const X = escolhida ? D.filter(t => fonte(t) === escolhida) : D, total = somar(X, 'despesa');
  const barras = (chaveDe, max, clique, ativo) => {
    const m = new Map(); for (const t of X) { const k = chaveDe(t); m.set(k.id, { nome: m.get(k.id)?.nome || k.nome, v: (m.get(k.id)?.v || 0) + t.valor, n: (m.get(k.id)?.n || 0) + 1 }); }
    const o = [...m.values()].filter(x => x.v > .005).sort((a, b) => b.v - a.v).slice(0, max);
    return o.length ? o.map(x => { const i = el('i'); i.style.width = x.v / o[0].v * 100 + '%';
      const b = el('button', { className: 'cat', onclick: () => clique(x.nome) }, el('span', {}, el('span', {}, x.nome), el('span', {}, reais(x.v) + (max < 50 ? ` (${x.n}x)` : total > 0 ? ` (${Math.round(x.v / total * 100)}%)` : ''))), el('div', { className: 'barra' }, i));
      b.setAttribute('aria-pressed', ativo === x.nome); return b; }) : [el('p', { className: 'vazio' }, 'Nenhum gasto aqui neste mês.')];
  };
  $('#cats').replaceChildren(...barras(t => ({ id: t.cat, nome: t.cat }), 50, c => { $('#fCat').value = $('#fCat').value === c ? '' : c; gastos(L); lista(); }, $('#fCat').value));
  $('#lugares').replaceChildren(...barras(t => { const nome = (t.desc.split('|').pop().trim() || t.desc); return { id: limpa(nome), nome }; }, 8, c => { $('#busca').value = $('#busca').value === c ? '' : c; gastos(L); lista(); }, $('#busca').value));
}
function filtros() {
  const enche = (s, nome, ops) => { const v = s.value; s.replaceChildren(el('option', { value: '' }, nome), ...ops.map(o => el('option', { value: o }, o))); if (ops.includes(v)) s.value = v; };
  enche($('#fBanco'), 'Todos os cartões e contas', [...new Set(E.lancamentos.filter(meu).map(fonte))].sort());
  enche($('#fCat'), 'Todas as categorias', [...E.categorias.despesas, ...E.categorias.receitas, E.categorias.fora]);
}
function lista() {
  const q = limpa($('#busca').value.trim()), b = $('#fBanco').value, c = $('#fCat').value;
  const L = E.lancamentos.filter(t => meu(t) && t.data.startsWith(mes) && (!b || fonte(t) === b) && (!c || t.cat === c) && (!q || limpa(t.desc + ' ' + t.quem).includes(q)));
  const nos = []; let d = '';
  for (const t of L) {
    if (t.data !== d) { d = t.data; nos.push(el('p', { className: 'dia' }, (d === E.hoje ? 'Hoje, ' : '') + dataBR(d, { weekday: 'long', day: 'numeric', month: 'long' }) + (d > E.hoje ? ' (ainda vai acontecer)' : ''))); }
    const op = x => el('option', { value: x, selected: x === t.cat }, x), g = (label, xs) => el('optgroup', { label }, ...xs.map(op));
    const s = el('select', { onchange: async () => {
      const n = E.lancamentos.filter(x => x.chave === t.chave).length;
      try { mostrar(await api('categoria', { chave: t.chave, cat: s.value })); avisar(n > 1 ? `Categoria mudada em ${n} lançamentos iguais. Os próximos já entram assim.` : 'Categoria mudada. Os próximos iguais já entram assim.'); }
      catch (e) { avisar(e.message); s.value = t.cat; }
    } }, ...(t.saiu ? [g('Gasto', E.categorias.despesas)] : [g('Entrada', E.categorias.receitas), g('Devolução de gasto', E.categorias.despesas)]), op(E.categorias.fora));
    s.setAttribute('aria-label', 'Categoria de ' + t.desc);
    nos.push(el('div', { className: 'lan' + (t.tipo === 'fora' ? ' fora' : '') },
      el('div', {}, el('p', {}, t.desc + (t.parcela ? ` (parcela ${t.parcela})` : '')), el('p', { className: 'sub' }, [t.quem, t.banco + (t.cartao ? ', cartão' : ''), t.provisorio && 'aguardando o banco confirmar'].filter(Boolean).join(' · '))),
      s, el('span', { className: 'v' + (t.saiu ? '' : ' in') }, (t.saiu ? '− ' : '+ ') + reais(Math.abs(t.valor)))));
  }
  $('#lista').replaceChildren(...(nos.length ? nos : [el('p', { className: 'vazio' }, 'Nenhum lançamento aqui.')]));
}
function linhaBanco(nome = '', id = '') {
  const n = el('input', { value: nome, placeholder: 'Banco' }), i = el('input', { value: id, placeholder: 'itemId', autocomplete: 'off', spellcheck: false });
  n.setAttribute('aria-label', 'Nome do banco'); i.setAttribute('aria-label', 'itemId ' + nome); $('#bancos').append(el('div', { className: 'bk' }, n, i));
}
function conexoes() {
  $('#cid').value = E.clientId; $('#sec').value = ''; $('#sec').placeholder = E.minhaConexao ? 'Já salvo. Preencha só para trocar.' : ''; $('#erroCon').textContent = '';
  $('#bancos').replaceChildren();
  const tem = E.conexoes; tem.forEach(b => linhaBanco(b.nome, b.itemId));
  if (!tem.length) linhaBanco();
  $('#con').showModal();
}
$('#fCon').addEventListener('submit', async e => {
  e.preventDefault(); const b = $('#salvar'); b.disabled = true; b.textContent = 'Conectando…'; $('#erroCon').textContent = '';
  try {
    mostrar(await api('conexoes', { clientId: $('#cid').value, clientSecret: $('#sec').value,
      bancos: [...document.querySelectorAll('.bk')].map(l => ({ nome: l.children[0].value, itemId: l.children[1].value })) }));
    $('#sec').value = ''; $('#con').close();
  } catch (x) { $('#erroCon').textContent = x.message; }
  b.disabled = false; b.textContent = 'Conectar';
});
$('#mais').onclick = () => linhaBanco(); $('#fechar').onclick = () => $('#con').close(); $('#abrirCon').onclick = conexoes;
$('#ant').onclick = () => { mes = somaMes(mes, -1); desenhar(); }; $('#prox').onclick = () => { mes = somaMes(mes, 1); desenhar(); };
$('#busca').oninput = lista; $('#fBanco').onchange = desenhar; $('#agAnt').onclick = () => { agI--; agenda(); }; $('#agProx').onclick = () => { agI++; agenda(); }; $('#fCat').onchange = desenhar;
$('#atualizar').onclick = async () => {
  $('#atualizar').disabled = true; $('#sinc').textContent = 'Buscando nos bancos…';
  try { mostrar(await api('sincronizar')); } catch (e) { avisar(e.conhecido ? e.message : 'Sem internet. Tente de novo.'); $('#atualizar').disabled = false; }
};

// ---------- entrar ----------
const codigo = (location.hash.match(/^#convite=([0-9a-f]{40})$/) || [])[1];
function porta() {
  E = null; $('#topo').hidden = $('#painel').hidden = $('#vazio').hidden = true; $('#avisos').replaceChildren(); $('#entrada').hidden = false;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (codigo) { $('#txtEntrar').textContent = 'Crie o seu acesso. Escolha uma senha com pelo menos 10 caracteres.'; $('#btEntrar').textContent = 'Criar acesso'; $('#senha').autocomplete = 'new-password'; $('#senha').minLength = 10; }
}
$('#fEntrar').addEventListener('submit', async e => {
  e.preventDefault(); const b = $('#btEntrar'), email = $('#email').value.trim(), senha = $('#senha').value; b.disabled = true; $('#erroEntrar').textContent = '';
  try {
    if (codigo && location.hash) { await api('convite', { codigo, email, senha }, true); history.replaceState(null, '', location.pathname); $('#btEntrar').textContent = 'Entrar'; $('#txtEntrar').textContent = 'Acesso criado. Entre com seu e-mail e sua senha.'; }
    guardar(await auth('token?grant_type=password', { email, password: senha })); $('#senha').value = ''; await vigiar();
  } catch (x) { $('#erroEntrar').textContent = x.conhecido ? x.message : x.status === 400 ? 'E-mail ou senha não conferem.' : x.status === 429 ? 'Muitas tentativas. Espere um pouco.' : 'Sem resposta. Confira a internet.'; }
  b.disabled = false;
});
$('#sair').onclick = async () => {
  try { const p = await inscricao(); if (p) await p.unsubscribe(); await auth('logout?scope=local', {}, { Authorization: 'Bearer ' + sessao.a }); } catch { /* sai deste aparelho de qualquer jeito */ }
  guardar(null); porta();
};
$('#conVazio').onclick = conexoes;

// ---------- avisos ----------
const registro = 'serviceWorker' in navigator ? navigator.serviceWorker.register('sw.js').catch(() => null) : Promise.resolve(null);
const inscricao = async () => (await registro)?.pushManager?.getSubscription() ?? null;
const instalado = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const iphone = /iPhone|iPad/.test(navigator.userAgent);
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function telaAvisos() {
  const tem = 'PushManager' in window && await inscricao(), pode = 'PushManager' in window && (!iphone || instalado());
  $('#avTxt').textContent = tem && Notification.permission === 'granted' ? 'Ativadas neste aparelho.' : !pode ? (iphone ? 'Primeiro instale: no Safari, toque em Compartilhar, depois em Adicionar à Tela de Início. Abra pelo ícone novo e volte aqui.' : 'Este navegador não aceita notificações.')
    : Notification.permission === 'denied' ? 'Estão bloqueadas. Libere nos Ajustes do celular, em Notificações, Meu Dinheiro.' : 'Você recebe um aviso a cada gasto seu e de quem mora com você.';
  $('#ativar').hidden = !pode || Notification.permission === 'denied' || (tem && Notification.permission === 'granted'); $('#testar').hidden = !tem;
}
const tentar = async (b, f) => { b.disabled = true; $('#erroAv').textContent = ''; try { await f(); } catch (e) { $('#erroAv').textContent = e.conhecido ? e.message : 'Não deu certo. Tente de novo.'; } b.disabled = false; };
$('#abrirAv').onclick = () => { $('#erroAv').textContent = ''; $('#passos').hidden = true; $('#gerar').textContent = E.temAtalho ? 'Criar outra chave' : 'Criar minha chave'; $('#av').showModal(); telaAvisos(); };
$('#fecharAv').onclick = () => $('#av').close();
$('#ativar').onclick = () => tentar($('#ativar'), async () => {
  if (await Notification.requestPermission() === 'granted') {
    const p = await (await registro).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(E.chavePush) });
    await api('aparelho', p.toJSON());
  }
  await telaAvisos();
});
$('#testar').onclick = () => tentar($('#testar'), async () => { await api('testar'); avisar('Teste enviado. Ele chega em alguns segundos.'); });
$('#gerar').onclick = () => tentar($('#gerar'), async () => { const r = await api('atalho'); $('#cEnd').textContent = CFG.api + 'gasto'; $('#cCha').textContent = r.chave; $('#passos').hidden = false; E.temAtalho = true; });
document.querySelectorAll('[data-c]').forEach(b => { b.onclick = async () => { await navigator.clipboard.writeText($('#' + b.dataset.c).textContent); avisar('Copiado.'); }; });

let ultimo = '', relogio = 0;
async function vigiar() {
  clearTimeout(relogio);
  if (!sessao) return porta();
  try {
    const n = await api('estado'), s = JSON.stringify(n);
    // Não redesenha enquanto você está mexendo em um campo.
    if (!E || (s !== ultimo && !document.activeElement?.matches('select,input'))) { ultimo = s; mostrar(n); }
  } catch (e) { if (sessao) { $('#topo').hidden = false; $('#sinc').textContent = e.conhecido ? e.message : 'Sem internet. Mostro os dados quando voltar.'; } }
  if (sessao) relogio = setTimeout(vigiar, E?.sincronizando ? 4000 : 300000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && sessao) vigiar(); });
vigiar();
