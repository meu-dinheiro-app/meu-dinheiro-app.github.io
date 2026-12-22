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
// ---------- em que grupo e de que tipo é cada gasto ----------
const GRUPOS = [
  ['Alimentação', '#257de0', ['Comida e delivery', 'Mercado']],
  ['Transporte', '#f47230', ['Transporte']],
  ['Compras', '#00b894', ['Compras']],
  ['Casa e assinaturas', '#f2a600', ['Casa e contas', 'Assinaturas']],
  ['Dívidas e taxas', '#008a17', ['Dívidas e financiamentos', 'Cartão do pai', 'Taxas e impostos']],
  ['Pix para pessoas', '#6a4ce2', ['Transferências e Pix', 'Para o Felipe']],
  ['Saúde', '#ec4647', ['Saúde']],
  ['Outros', '#8a949c', []],
];
const grupoDe = t => (GRUPOS.find(g => g[2].includes(t.cat)) || GRUPOS.at(-1))[0];
const corDe = g => GRUPOS.find(x => x[0] === g)[1];
// Marcas valem em qualquer categoria; as outras separações só dentro da categoria indicada.
const TIPOS = [
  ['iFood', /\bifd\b|ifood/], ['99Food', /99 ?food/], ['Rappi', /\brappi/], ['Zé Delivery', /ze delivery/],
  ['Uber', /\buber\b/], ['99 (corridas)', /\b99\b|99 ?(app|pop|tecnologia)/, 'Transporte'],
  ['Shopee', /shopee|\bshpp\b/], ['Mercado Livre', /mercado ?livre|\bmelimais/], ['Shein', /shein/], ['Temu', /\btemu\b/], ['TikTok Shop', /tiktok shop/], ['Amazon', /amazon/],
  ['Aluguel de carro', /unidas|europcar|localiza|movida/, 'Transporte'], ['Pedágio e estacionamento', /sem.?parar|veloe|\bfpay|concessionaria|parking|estacion|pedagio/, 'Transporte'],
  ['Combustível', /posto|\bcombu|rede confianca|ipiranga|petrobras|\bgraal\b|\bshell\b/, 'Transporte'], ['Farmácia', /drog|farmac|pague ?menos/, 'Saúde'],
];
const RESTO = { 'Comida e delivery': 'Restaurantes e lanches', Transporte: 'Outros de transporte', Compras: 'Outras lojas' };
const tipoDe = t => { if (t.tp) return t.tp; const s = limpa(t.desc + ' ' + t.quem); return t.tp = (TIPOS.find(([, re, cat]) => (!cat || cat === t.cat) && re.test(s)) || [RESTO[t.cat] || t.cat])[0]; };
const lugarDe = t => (t.desc.split('|').pop().trim() || t.desc).replace(/\s+\d{1,2}\/\d{1,2}$/, '');
// O que se paga ao pai é um cartão à parte, mesmo saindo por Pix.
const fonte = t => t.cat === 'Cartão do pai' ? t.cat : (t.cartao ? 'Cartão ' : 'Conta ') + t.banco;

// ---------- filtros ----------
let aba = 'resumo', per = 1, grupo = '', tipos = new Set(), todosTipos = false, mostra = 40;
const gente = () => [...new Set(E.contas.map(c => c.membro))];
const ehAtual = () => mes === E.hoje.slice(0, 7);
// O período escolhido e o anterior do mesmo tamanho; no mês em andamento, compara até o mesmo dia.
function janela(n) {
  const fim = ehAtual() ? E.hoje.slice(7) : '-31', ini = somaMes(mes, 1 - n);
  return { de: ini + '-01', ate: ehAtual() ? E.hoje : mes + '-31', deA: somaMes(ini, -n) + '-01', ateA: somaMes(mes, -n) + fim };
}
const primeiroDia = () => E.lancamentos.at(-1)?.data || E.hoje;
const temAntes = j => primeiroDia().slice(0, 7) < j.deA.slice(0, 7) || primeiroDia() <= j.deA.slice(0, 8) + '05';
const entre = (l, a, b) => l.filter(t => t.data >= a && t.data <= b);
const base = () => { const q = limpa($('#busca').value.trim()), b = $('#fBanco').value; return E.lancamentos.filter(t => meu(t) && t.data <= E.hoje && (!b || fonte(t) === b) && (!q || limpa(t.desc + ' ' + t.quem).includes(q))); };
const passa = t => (!grupo || grupoDe(t) === grupo) && (!tipos.size || tipos.has(tipoDe(t)));
const juntar = (l, f) => { const m = new Map(); for (const t of l) { const k = f(t), id = limpa(k), x = m.get(id) || { nome: k, v: 0, n: 0 }; x.v += t.valor; if (t.valor > 0) x.n++; m.set(id, x); } return [...m.values()].filter(x => x.v > .005).sort((a, b) => b.v - a.v); };
const eLista = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l.at(-1);
const aperta = (b, sim) => { b.setAttribute('aria-pressed', !!sim); return b; };
const quemGasta = () => pessoa ? pessoa + ' gastou' : gente().length > 1 ? 'Vocês gastaram' : 'Você gastou';
const nomePer = () => per === 1 ? 'em ' + nomeMes(mes).toLowerCase() : `nos últimos ${per} meses${ehAtual() ? '' : ', até ' + nomeMes(mes).toLowerCase()}`;
const compara = (agora, antes, n) => { const d = agora - antes, q = n > 1 ? `nos ${n} meses anteriores` : ehAtual() ? 'no mês passado até o mesmo dia' : 'no mês anterior'; return Math.abs(d) < 1 ? `Igual ao que foi ${q}` : `${reais(Math.abs(d))} a ${d > 0 ? 'mais' : 'menos'} do que ${q}`; };
function irGastos(g = '', ts = []) { grupo = g; tipos = new Set(ts); per = 1; $('#busca').value = ''; $('#fBanco').value = ''; $('#fVer').value = 'despesa'; mostra = 40; trocar('gastos'); }
function trocar(a) { aba = a; desenhar(); scrollTo(0, 0); }

function desenhar() {
  document.querySelectorAll('[data-aba]').forEach(b => aperta(b, b.dataset.aba === aba));
  for (const a of ['resumo', 'gastos', 'contas']) $('#p-' + a).hidden = a !== aba;
  const g = gente(); $('#tempo').hidden = aba === 'contas'; $('#pessoas').hidden = g.length < 2 || aba === 'contas';
  $('#pessoas').replaceChildren(...['', ...g].map(p => aperta(el('button', { onclick: () => { pessoa = p; desenhar(); } }, p || 'Nós dois'), pessoa === p)));
  $('#mes').textContent = nomeMes(mes); $('#ant').disabled = mes <= primeiroDia().slice(0, 7); $('#prox').disabled = ehAtual();
  opcoes();
  if (aba === 'resumo') resumo(); else if (aba === 'gastos') gastos(); else { agenda(); assinaturas(); parcelas(); }
}
function opcoes() {
  const s = $('#fBanco'), v = s.value, ops = [...new Set(E.lancamentos.filter(meu).map(fonte))].sort();
  s.replaceChildren(el('option', { value: '' }, 'Todos os cartões e contas'), ...ops.map(o => el('option', { value: o }, o))); if (ops.includes(v)) s.value = v;
}

// ---------- resumo ----------
function resumo() {
  const j = janela(1), M = E.lancamentos.filter(meu), L = entre(M, j.de, j.ate), A = entre(M, j.deA, j.ateA), entrou = somar(L, 'receita'), gastou = somar(L, 'despesa'), tem = temAntes(j);
  const card = (cls, r, v, ...sub) => el('div', { className: cls }, el('p', { className: 'rot' }, r), el('p', { className: 'num' }, v), ...sub), sub = t => el('p', { className: 'sub' }, t);
  const saldo = E.contas.filter(c => meu(c) && c.type === 'BANK').reduce((s, c) => s + c.balance, 0), sobra = entrou - gastou;
  $('#resumo').replaceChildren(card('tem', 'Você tem agora nas contas', reais(saldo), sub(`Gasto de hoje: ${reais(somar(M.filter(t => t.data === E.hoje), 'despesa'))}`)),
    card('', 'Entrou', reais(entrou)), card('', 'Gastou', reais(gastou), tem ? sub(compara(gastou, somar(A, 'despesa'), 1)) : null),
    card(sobra < 0 ? 'neg' : '', sobra < 0 ? 'Gastou mais do que entrou' : 'Sobrou', reais(Math.abs(sobra))), limite(gastou));
  const D = L.filter(t => t.tipo === 'despesa'), G = juntar(D, grupoDe), total = G.reduce((s, x) => s + x.v, 0);
  rosca(G, total);
  $('#grupos').replaceChildren(...(G.length ? G.map(x => {
    const partes = juntar(D.filter(t => grupoDe(t) === x.nome), tipoDe).slice(0, 3).map(p => `${p.nome} ${curto0(p.v)}`), q = el('i', { className: 'q' }); q.style.background = corDe(x.nome);
    return el('button', { className: 'gru', onclick: () => irGastos(x.nome) }, q, el('span', { className: 'gn' }, el('b', {}, x.nome), el('small', {}, partes.join(' · '))), el('span', { className: 'gv' }, el('b', {}, reais(x.v)), el('small', {}, Math.round(x.v / total * 100) + '%')));
  }) : [el('p', { className: 'vazio' }, 'Nenhum gasto neste mês.')]));
  destaques(D, A.filter(t => t.tipo === 'despesa'), tem);
  meses(); cartoes();
}
function destaques(D, A, tem) {
  const ls = [], soma = l => l.reduce((s, t) => s + t.valor, 0), linha = (tit, txt, ir) => ls.push(el('button', { className: 'des', onclick: ir }, el('b', {}, tit), el('span', {}, txt)));
  const apps = ['iFood', '99Food', 'Rappi', 'Zé Delivery'], del = D.filter(t => apps.includes(tipoDe(t))), usados = juntar(del, tipoDe);
  if (usados.length) linha(`${reais(soma(del))} em aplicativo de comida`, usados.map(x => `${x.nome} ${reais(x.v)} (${x.n}x)`).join(', ') + (tem ? '. ' + compara(soma(del), soma(A.filter(t => apps.includes(tipoDe(t)))), 1) : '') + '.', () => irGastos('', usados.map(x => x.nome)));
  if (tem) {
    const an = new Map(juntar(A, grupoDe).map(x => [x.nome, x.v])), v = juntar(D, grupoDe).map(x => ({ ...x, d: x.v - (an.get(x.nome) || 0) })).sort((a, b) => b.d - a.d)[0];
    if (v && v.d > 20) linha(`${v.nome} foi o que mais subiu`, `${reais(v.v)}, ${reais(v.d)} a mais do que ${ehAtual() ? 'no mês passado até o mesmo dia' : 'no mês anterior'}.`, () => irGastos(v.nome));
  }
  const rep = juntar(D, lugarDe).sort((a, b) => b.n - a.n)[0];
  if (rep && rep.n > 2) linha(`${rep.n} compras em ${rep.nome}`, `Foi o lugar mais repetido. Somou ${reais(rep.v)}.`, () => { irGastos(); $('#busca').value = rep.nome; desenhar(); });
  $('#cxDes').hidden = !ls.length; $('#destaques').replaceChildren(...ls);
}
function cartoes() {
  $('#contas').replaceChildren(...[...Map.groupBy(E.contas.filter(meu), c => c.banco)].map(([b, cs]) => el('div', { className: 'conta' }, el('b', {}, b), ...cs.flatMap(c => {
    const l = (a, v, cls = '') => el('div', { className: 'par ' + cls }, el('span', {}, a), el('span', {}, v));
    if (c.type === 'BANK') return [l(c.subtype === 'SAVINGS_ACCOUNT' ? 'Poupança' : 'Na conta', reais(c.balance))];
    const i = el('i'), t = c.balance + (c.livre || 0); i.style.width = t > 0 ? Math.max(0, Math.min(1, c.balance / t)) * 100 + '%' : 0;
    return [l('Usado no cartão', reais(c.balance)), ...(c.livre != null ? [el('div', { className: 'barra' }, i), l('Ainda pode usar', reais(c.livre), 'forte')] : []),
      ...(c.vencimento ? [l('Vencimento da fatura', dataBR(c.vencimento.slice(0, 10), { day: '2-digit', month: '2-digit' }), 'sub')] : [])];
  }))));
}

// ---------- gráficos ----------
const sv = (t, a, txt) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
function dica(alvo, txt) {
  const t = $('#dica'), poe = (x, y) => { t.textContent = txt; t.hidden = false; t.style.left = Math.max(8, Math.min(x + 14, innerWidth - t.offsetWidth - 8)) + 'px'; t.style.top = Math.max(8, y - t.offsetHeight - 10) + 'px'; }, some = () => { t.hidden = true; };
  alvo.addEventListener('pointermove', e => poe(e.clientX, e.clientY)); alvo.addEventListener('pointerleave', some); alvo.addEventListener('blur', some);
  alvo.addEventListener('focus', () => { const r = alvo.getBoundingClientRect(); poe(r.left, r.top + 50); });
}
function clicavel(a, txt, ir) { a.setAttribute('tabindex', 0); a.setAttribute('role', 'button'); a.setAttribute('aria-label', txt); dica(a, txt); const f = () => { $('#dica').hidden = true; ir(); }; a.addEventListener('click', f); a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }); return a; }
function rosca(G, total) {
  const s = sv('svg', { viewBox: '0 0 220 220', role: 'group', 'aria-label': 'Gastos do mês por grupo' }), R = 92, C = 2 * Math.PI * R; let ang = 0;
  s.append(sv('circle', { cx: 110, cy: 110, r: R, class: 'aro' }));
  for (const [nome, cor] of GRUPOS) {
    const x = G.find(g => g.nome === nome); if (!x) continue; const f = x.v / total, comp = Math.max(1.5, f * C - (G.length > 1 ? 3 : 0));
    s.append(clicavel(sv('circle', { cx: 110, cy: 110, r: R, class: 'fatia', stroke: cor, 'stroke-dasharray': `${comp} ${C}`, transform: `rotate(${ang * 360 - 90} 110 110)` }), `${nome}\n${reais(x.v)} (${Math.round(f * 100)}%)`, () => irGastos(nome))); ang += f;
  }
  s.append(sv('text', { x: 110, y: 104, 'text-anchor': 'middle' }, 'Total gasto'), sv('text', { x: 110, y: 130, 'text-anchor': 'middle', class: 'tot' }, reais(total)));
  $('#rosca').replaceChildren(s);
}
// Gráfico de 12 meses, desenhado na largura real da tela para o texto ficar legível no celular.
function grafico(onde, D, series, tipo, marcado, ir) {
  const W = Math.max(280, onde.clientWidth), H = 240, x0 = 46, y0 = H - 28, topo = 12, max = Math.max(...D.flatMap(d => series.map(s => d[s.k])), 100);
  const bruto = max / 4, p = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= bruto), n = Math.ceil(max / passo), y = v => y0 - Math.max(0, v) / (passo * n) * (y0 - topo), larg = (W - x0) / D.length, meio = i => x0 + larg * (i + .5);
  const g = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': series.map(s => s.nome).join(' e ') + ', últimos 12 meses' });
  for (let i = 0; i <= n; i++) g.append(sv('line', { x1: x0, x2: W, y1: y(i * passo), y2: y(i * passo), class: 'grade' }), sv('text', { x: x0 - 8, y: y(i * passo) + 4, 'text-anchor': 'end' }, curto(i * passo)));
  if (tipo === 'linha') for (const s of series) {
    const pts = D.map((d, i) => `${meio(i)} ${y(d[s.k])}`).join('L');
    g.append(sv('path', { d: `M${meio(0)} ${y0}L${pts}L${meio(D.length - 1)} ${y0}Z`, class: 'area ' + s.k }), sv('path', { d: 'M' + pts, class: 'linha ' + s.k }), ...D.map((d, i) => sv('circle', { cx: meio(i), cy: y(d[s.k]), r: 4, class: 'ponto ' + s.k })));
  } else D.forEach((d, i) => { const v = d[series[0].k]; if (v <= 0) return; const bw = Math.min(30, larg * .62), a = y(v), r = Math.min(4, y0 - a), x = meio(i) - bw / 2; g.append(sv('path', { class: 'col' + (marcado(d.m) ? ' on' : ''), d: `M${x} ${y0}V${a + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0}z` })); });
  D.forEach((d, i) => {
    if (larg >= 27 || (D.length - 1 - i) % 2 === 0) g.append(sv('text', { x: meio(i), y: H - 8, 'text-anchor': 'middle', class: marcado(d.m) ? 'sel' : '' }, dataBR(d.m + '-01', { month: 'short' }).replace('.', '')));
    g.append(clicavel(sv('rect', { x: x0 + i * larg, y: 0, width: larg, height: H, class: 'alvo' }), `${nomeMes(d.m)}\n` + series.map(s => `${s.nome} ${reais(d[s.k])}`).join('\n'), () => ir(d.m)));
  });
  onde.replaceChildren(g);
}
const doze = f => Array.from({ length: 12 }, (_, i) => somaMes(E.hoje.slice(0, 7), i - 11)).map(m => ({ m, ...f(m) }));
function meses() {
  const P = Map.groupBy(E.lancamentos.filter(t => meu(t) && t.data <= E.hoje), t => t.data.slice(0, 7)), D = doze(m => { const l = P.get(m) || []; return { e: somar(l, 'receita'), g: Math.max(0, somar(l, 'despesa')) }; });
  grafico($('#grafMeses'), D, [{ k: 'e', nome: 'Entrou' }, { k: 'g', nome: 'Gastou' }], 'linha', m => m === mes, m => { mes = m; desenhar(); });
  $('#tabMeses').replaceChildren(tabela(['Mês', 'Entrou', 'Gastou', 'Diferença'], D.toReversed().map(d => [mesCurto(d.m), reais(d.e), reais(d.g), reais(d.e - d.g)])));
}

// ---------- gastos ----------
function gastos() {
  const j = janela(per), B = base().filter(t => t.tipo === 'despesa'), noPer = entre(B, j.de, j.ate), refaz = () => { mostra = 40; gastos(); };
  $('#periodos').replaceChildren(...[[1, 'Só este mês'], [3, '3 meses'], [6, '6 meses'], [12, '12 meses']].map(([n, t]) => aperta(el('button', { onclick: () => { per = n; refaz(); } }, t), per === n)));
  const chip = (nome, v, on, f, cor) => { const q = cor && el('i', { className: 'q' }); if (q) q.style.background = cor; return aperta(el('button', { onclick: f }, q || null, el('span', {}, nome), el('b', {}, curto0(v))), on); };
  const G = juntar(noPer, grupoDe); if (grupo && !G.some(x => x.nome === grupo)) G.push({ nome: grupo, v: 0 });
  $('#fGrupos').replaceChildren(aperta(el('button', { onclick: () => { grupo = ''; tipos.clear(); refaz(); } }, 'Tudo'), !grupo), ...G.map(x => chip(x.nome, x.v, grupo === x.nome, () => { grupo = grupo === x.nome ? '' : x.nome; tipos.clear(); refaz(); }, corDe(x.nome))));
  const T = juntar(noPer.filter(t => !grupo || grupoDe(t) === grupo), tipoDe); for (const n of tipos) if (!T.some(x => x.nome === n)) T.push({ nome: n, v: 0 });
  const V = todosTipos || T.length <= 9 ? T : T.filter((x, i) => i < 7 || tipos.has(x.nome) || ['iFood', '99Food'].includes(x.nome));
  $('#fTipos').replaceChildren(...V.map(x => chip(x.nome, x.v, tipos.has(x.nome), () => { tipos.has(x.nome) ? tipos.delete(x.nome) : tipos.add(x.nome); refaz(); })),
    ...(T.length > V.length || todosTipos && T.length > 9 ? [el('button', { className: 'link', onclick: () => { todosTipos = !todosTipos; gastos(); } }, todosTipos ? 'Ver menos' : `Ver mais ${T.length - V.length}`)] : []));
  $('#limpar').hidden = !(grupo || tipos.size || $('#busca').value || $('#fBanco').value || per > 1);

  const X = noPer.filter(passa), total = X.reduce((s, t) => s + t.valor, 0), n = X.filter(t => t.valor > 0).length, oque = tipos.size ? eLista([...tipos]) : grupo || '';
  const antes = entre(B, j.deA, j.ateA).filter(passa).reduce((s, t) => s + t.valor, 0), todo = entre(E.lancamentos.filter(t => meu(t) && t.tipo === 'despesa'), j.de, j.ate).reduce((s, t) => s + t.valor, 0);
  const b = $('#fBanco').value, q = $('#busca').value.trim(), dado = (r, v) => el('div', {}, el('span', {}, r), el('b', {}, v));
  $('#resultado').replaceChildren(el('p', { className: 'rot' }, `${quemGasta()}${oque ? ' com ' + oque : ''} ${nomePer()}${b ? ', ' + b : ''}${q ? `, buscando “${q}”` : ''}`), el('p', { className: 'num' }, reais(total)),
    temAntes(j) && (total || antes) ? el('p', { className: 'sub' }, compara(total, antes, per) + '.') : null,
    el('div', { className: 'dados' }, dado('Compras', String(n)), dado('Média por compra', reais(n ? total / n : 0)), per > 1 ? dado('Média por mês', reais(total / per)) : null, total !== todo && todo > 0 ? dado('Do total gasto', Math.round(total / todo * 100) + '%') : null));
  const P = Map.groupBy(B.filter(passa), t => t.data.slice(0, 7)), deM = j.de.slice(0, 7);
  $('#titMeses').textContent = (oque || 'Gastos') + ', mês a mês';
  grafico($('#grafGastos'), doze(m => ({ g: Math.max(0, somar(P.get(m) || [], 'despesa')) })), [{ k: 'g', nome: 'Gastou' }], 'barra', m => m >= deM && m <= mes, m => { mes = m; per = 1; mostra = 40; desenhar(); });
  const barras = (l, cor, clique) => l.length ? l.map(x => { const i = el('i'); i.style.width = x.v / l[0].v * 100 + '%'; if (cor) i.style.background = cor(x);
    return el('button', { className: 'cat', onclick: () => clique(x.nome) }, el('span', {}, el('span', {}, x.nome), el('span', {}, el('b', {}, reais(x.v)), ` ${x.n}x`)), el('div', { className: 'barra' }, i)); }) : [el('p', { className: 'vazio' }, 'Nenhum gasto com esses filtros.')];
  const porTipo = grupo || tipos.size;
  $('#cats').replaceChildren(...barras(juntar(X, porTipo ? tipoDe : grupoDe), porTipo ? grupo && (() => corDe(grupo)) : x => corDe(x.nome), x => { if (porTipo) tipos = new Set(tipos.size === 1 && tipos.has(x) ? [] : [x]); else grupo = x; refaz(); }));
  $('#lugares').replaceChildren(...barras(juntar(X, lugarDe).slice(0, 8), grupo && (() => corDe(grupo)), x => { $('#busca').value = q === x ? '' : x; refaz(); }));
  lista(j);
}
function lista(j) {
  const ver = $('#fVer').value, L = ver === 'despesa' ? entre(base(), j.de, j.ate).filter(t => t.tipo === ver && passa(t)) : entre(base(), j.de, j.ate).filter(t => t.tipo === ver);
  const nos = []; let d = '';
  for (const t of L.slice(0, mostra)) {
    if (t.data !== d) { d = t.data; nos.push(el('p', { className: 'dia' }, (d === E.hoje ? 'Hoje, ' : '') + dataBR(d, { weekday: 'long', day: 'numeric', month: 'long' }))); }
    const op = x => el('option', { value: x, selected: x === t.cat }, x), g = (label, xs) => el('optgroup', { label }, ...xs.map(op));
    const s = el('select', { onchange: async () => {
      const n = E.lancamentos.filter(x => x.chave === t.chave).length;
      try { mostrar(await api('categoria', { chave: t.chave, cat: s.value })); avisar(n > 1 ? `Categoria mudada em ${n} lançamentos iguais. Os próximos já entram assim.` : 'Categoria mudada. Os próximos iguais já entram assim.'); }
      catch (e) { avisar(e.message); s.value = t.cat; }
    } }, ...(t.saiu ? [g('Gasto', E.categorias.despesas)] : [g('Entrada', E.categorias.receitas), g('Devolução de gasto', E.categorias.despesas)]), op(E.categorias.fora));
    s.setAttribute('aria-label', 'Categoria de ' + t.desc);
    nos.push(el('div', { className: 'lan' + (t.tipo === 'fora' ? ' fora' : '') },
      el('div', {}, el('p', {}, lugarDe(t) + (t.parcela ? ` (parcela ${t.parcela})` : '')), el('p', { className: 'sub' }, [t.quem, t.banco + (t.cartao ? ', cartão' : ''), t.provisorio && 'aguardando o banco confirmar'].filter(Boolean).join(' · '))),
      s, el('span', { className: 'v' + (t.saiu ? '' : ' in') }, (t.saiu ? '− ' : '+ ') + reais(Math.abs(t.valor)))));
  }
  if (L.length > mostra) nos.push(el('button', { className: 'mais', onclick: () => { mostra += 100; lista(j); } }, `Ver mais ${L.length - mostra}`));
  $('#lista').replaceChildren(...(nos.length ? nos : [el('p', { className: 'vazio' }, 'Nada aqui com esses filtros.')]));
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
const mesCurto = m => dataBR(m + '-01', { month: 'short', year: '2-digit' }).replace('.', '').replace(' de ', '/');
const tabela = (cab, linhas) => { const lin = (t, c) => el('tr', {}, ...c.map(x => el(t, {}, x))); return el('div', { className: 'rola' }, el('table', {}, lin('th', cab), ...linhas.map(l => lin('td', l)))); };
const grupoTit = (a, b) => el('p', { className: 'grupo' }, el('b', {}, a), el('span', {}, b));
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
$('#busca').oninput = $('#fBanco').onchange = $('#fVer').onchange = () => { mostra = 40; gastos(); };
$('#limpar').onclick = () => irGastos();
document.querySelectorAll('[data-aba]').forEach(b => { b.onclick = () => trocar(b.dataset.aba); });
let largura = innerWidth; addEventListener('resize', () => { if (innerWidth !== largura && E?.configurado) { largura = innerWidth; desenhar(); } });
$('#agAnt').onclick = () => { agI--; agenda(); }; $('#agProx').onclick = () => { agI++; agenda(); };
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
