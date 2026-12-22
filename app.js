'use strict';
const $ = s => document.querySelector(s);
const el = (tag, at = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
  e.append(...filhos.filter(f => f != null)); return e;
};
const reais = v => (Math.abs(v) < .005 ? 0 : v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const curto0 = v => 'R$\u00a0' + Math.round(v).toLocaleString('pt-BR');
const curto = v => v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : v.toLocaleString('pt-BR');
const dataBR = (d, o) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', o);
const nomeMes = m => { const s = dataBR(m + '-01', { month: 'long' }); return s[0].toUpperCase() + s.slice(1) + ' de ' + m.slice(0, 4); };
const somaMes = (m, n) => { const [a, b] = m.split('-').map(Number), d = new Date(Date.UTC(a, b - 1 + n, 1)); return d.toISOString().slice(0, 7); };
let agI = 0, pessoa = '', E = null, mes = null, dia = '';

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
let aba = 'inicio', per = 1, grupo = '', pote = '', tipos = new Set(), todosTipos = false, mostra = 40;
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
const passa = t => (!pote || t.pote === pote) && (!grupo || grupoDe(t) === grupo) && (!tipos.size || tipos.has(tipoDe(t)));
const juntar = (l, f) => { const m = new Map(); for (const t of l) { const k = f(t), id = limpa(k), x = m.get(id) || { nome: k, v: 0, n: 0 }; x.v += t.valor; if (t.valor > 0) x.n++; m.set(id, x); } return [...m.values()].filter(x => x.v > .005).sort((a, b) => b.v - a.v); };
const eLista = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l.at(-1);
const aperta = (b, sim) => { b.setAttribute('aria-pressed', !!sim); return b; };
const quemGasta = () => pessoa ? pessoa + ' gastou' : gente().length > 1 ? 'Vocês gastaram' : 'Você gastou';
const nomePer = () => per === 1 ? 'em ' + nomeMes(mes).toLowerCase() : `nos últimos ${per} meses${ehAtual() ? '' : ', até ' + nomeMes(mes).toLowerCase()}`;
const compara = (agora, antes, n) => { const d = agora - antes, q = n > 1 ? `nos ${n} meses anteriores` : ehAtual() ? 'no mês passado até o mesmo dia' : 'no mês anterior'; return Math.abs(d) < 1 ? `Igual ao que foi ${q}` : `${reais(Math.abs(d))} a ${d > 0 ? 'mais' : 'menos'} do que ${q}`; };
function irGastos(g = '', ts = []) { grupo = g; pote = ''; tipos = new Set(ts); per = 1; $('#busca').value = ''; $('#fBanco').value = ''; $('#fVer').value = 'despesa'; mostra = 40; trocar('gastos'); }
function trocar(a) { aba = a; desenhar(); scrollTo(0, 0); }

function desenhar() {
  document.querySelectorAll('[data-aba]').forEach(b => aperta(b, b.dataset.aba === aba));
  for (const a of ['inicio', 'gastos', 'contas']) $('#p-' + a).hidden = a !== aba;
  const g = gente(); $('#tempo').hidden = aba !== 'gastos'; $('#pessoas').hidden = g.length < 2 || aba !== 'gastos'; if (aba !== 'gastos') pessoa = '';
  $('#pessoas').replaceChildren(...['', ...g].map(p => aperta(el('button', { onclick: () => { pessoa = p; desenhar(); } }, p || 'Nós dois'), pessoa === p)));
  $('#mes').textContent = nomeMes(mes); $('#ant').disabled = mes <= primeiroDia().slice(0, 7); $('#prox').disabled = ehAtual();
  opcoes();
  if (aba === 'inicio') inicio(); else if (aba === 'gastos') gastos(); else { agenda(); assinaturas(); parcelas(); meses(); cartoes(); }
}
function opcoes() {
  const s = $('#fBanco'), v = s.value, ops = [...new Set(E.lancamentos.filter(meu).map(fonte))].sort();
  s.replaceChildren(el('option', { value: '' }, 'Todos os cartões e contas'), ...ops.map(o => el('option', { value: o }, o))); if (ops.includes(v)) s.value = v;
}

// ---------- início: conselhos e potes ----------
const juntos = () => gente().length > 1, agoraMes = () => E.hoje.slice(0, 7), arred = v => Math.max(10, Math.round(v / 10) * 10);
// Últimos 3 meses completos. O normal é a média deles.
function poteInfo(p) {
  const L = E.lancamentos.filter(t => t.pote === p.id && t.data <= E.hoje), no = m => L.filter(t => t.data.startsWith(m)), soma = l => l.reduce((s, t) => s + t.valor, 0);
  const inicio = primeiroDia().slice(8) > '05' ? somaMes(primeiroDia().slice(0, 7), 1) : primeiroDia().slice(0, 7);
  const antes = [-3, -2, -1].map(n => somaMes(agoraMes(), n)).filter(m => m >= inicio), hist = antes.map(m => ({ m, v: Math.max(0, soma(no(m))) })), atual = no(agoraMes()), gasto = soma(atual);
  const compras = L.filter(t => t.valor > 0 && t.data >= somaMes(agoraMes(), -3)), normal = hist.length ? hist.reduce((s, h) => s + h.v, 0) / hist.length : 0;
  return { ...p, gasto, n: atual.filter(t => t.valor > 0).length, normal, hist: [...hist, { m: agoraMes(), v: Math.max(0, gasto), agora: true }], porCompra: compras.length ? compras.reduce((s, t) => s + t.valor, 0) / compras.length : 0, sugere: normal > 30 ? arred(normal * .9) : gasto > 30 ? arred(gasto) : 0 };
}
function conselhos(P) {
  const dia = Number(E.hoje.slice(8)), dias = new Date(Number(E.hoje.slice(0, 4)), Number(E.hoje.slice(5, 7)), 0).getDate(), V = juntos() ? 'Vocês' : 'Você', ram = juntos() ? 'gastaram' : 'gastou', C = [];
  for (const p of P) {
    const acima = p.gasto - p.normal, ritmo = p.gasto / dia * dias;
    if (p.limite && p.gasto > p.limite) C.push({ p, tom: 'ruim', peso: 1e6 + p.gasto - p.limite, tit: `O pote de ${p.nome} acabou`, txt: `${V} ${ram} ${reais(p.gasto)}, e o limite era ${reais(p.limite)}. O melhor é segurar até o dia 1º.` });
    else if (p.limite && p.gasto >= p.limite * .8) C.push({ p, tom: 'olho', peso: 5e5 + p.gasto, tit: `${p.nome}: pote quase no fim`, txt: `Ainda dá para gastar ${reais(p.limite - p.gasto)} até o fim do mês.` });
    else if (!p.limite && p.normal > 30 && acima > Math.max(30, p.normal * .1)) C.push({ p, tom: 'ruim', peso: acima, tit: `${V} ${juntos() ? 'estão' : 'está'} gastando muito com ${p.nome.toLowerCase()}`, txt: `Já foram ${reais(p.gasto)} em ${p.n} ${p.n === 1 ? 'compra' : 'compras'}. O normal de um mês inteiro é ${curto0(p.normal)}, então são ${curto0(acima)} a mais.` });
    else if (!p.limite && p.normal > 30 && dia >= 7 && ritmo > p.normal * 1.25) C.push({ p, tom: 'olho', peso: (ritmo - p.normal) / 2, tit: `${p.nome} está indo rápido`, txt: `Já foram ${reais(p.gasto)}. Nesse ritmo, o mês fecha em ${curto0(ritmo)}, e o normal é ${curto0(p.normal)}.` });
  }
  return C.sort((a, b) => b.peso - a.peso);
}
const verCompras = p => { grupo = ''; tipos.clear(); pote = p.id; per = 1; mes = agoraMes(); $('#busca').value = $('#fBanco').value = ''; $('#fVer').value = 'despesa'; mostra = 40; $('#cada').open = true; trocar('gastos'); };
const poteBarras = (p, lim = 0) => {
  const max = Math.max(...p.hist.map(h => h.v), lim, 1), c = el('div', { className: 'pbar' }, ...p.hist.map(h => { const i = el('i'); i.style.height = Math.max(3, h.v / max * 100) + '%'; return el('div', { className: h.agora ? 'on' : '' }, el('b', {}, curto0(h.v)), el('span', { className: 'cano' }, i), el('small', {}, h.agora ? 'agora' : dataBR(h.m + '-01', { month: 'short' }).replace('.', ''))); }));
  return c;
};
let serie = 0;
function desenhoPote(p) {
  const s = sv('svg', { viewBox: '0 0 100 118', 'aria-hidden': 'true', class: 'vidro' }), corpo = 'M20 20H80Q90 26 90 40V96Q90 112 74 112H26Q10 112 10 96V40Q10 26 20 20Z', id = 'pt' + ++serie, resta = p.limite ? Math.max(0, Math.min(1, 1 - p.gasto / p.limite)) : 0;
  if (p.limite) {
    const topo = 112 - resta * 82, c = sv('clipPath', { id }); c.append(sv('path', { d: corpo })); s.append(c, sv('path', { d: corpo, class: 'fundo' }));
    if (resta > 0) { const g = sv('g', { 'clip-path': `url(#${id})` }); g.append(sv('path', { class: 'agua', d: `M0 ${topo}Q25 ${topo - 5} 50 ${topo}T100 ${topo}V118H0Z` })); s.append(g); }
    s.append(sv('path', { d: corpo, class: 'borda' }), sv('path', { d: 'M21 44V88', class: 'brilho' }));
  } else s.append(sv('path', { d: corpo, class: 'borda vazia' }), sv('path', { d: 'M50 54V82M36 68H64', class: 'cruz' }));
  s.append(sv('rect', { x: 20, y: 6, width: 60, height: 12, rx: 5, class: 'tampa' })); return s;
}
function cartaoPote(p) {
  const f = p.limite ? p.gasto / p.limite : 0, cls = !p.limite ? 'sem' : f > 1 ? 'ruim' : f >= .8 ? 'olho' : 'bom';
  return el('button', { className: 'pote ' + cls, onclick: () => abrirPote(p) }, desenhoPote(p), el('b', {}, p.nome),
    ...(p.limite ? [el('strong', {}, f > 1 ? `Passou ${curto0(p.gasto - p.limite)}` : `Ainda pode ${curto0(p.limite - p.gasto)}`), el('small', {}, `Gastou ${curto0(p.gasto)} de ${curto0(p.limite)}`)]
      : [el('strong', {}, 'Colocar limite'), el('small', {}, `Já gastou ${curto0(p.gasto)}`)]));
}
function inicio() {
  const P = E.potes.map(poteInfo), C = conselhos(P), com = P.filter(p => p.limite), H = C[0], botao = (t, f, cls = '') => el('button', { className: cls, onclick: f }, t);
  if (H) $('#conselho').replaceChildren(el('div', { className: 'fala ' + H.tom }, el('div', {}, el('h2', {}, H.tit), el('p', {}, H.txt), el('div', { className: 'bts' }, botao(H.p.limite ? 'Mudar o limite' : 'Colocar um limite', () => abrirPote(H.p), 'pri'), botao('Ver as compras', () => verCompras(H.p)))), poteBarras(H.p)));
  else { const b = P.filter(p => p.normal > 30).sort((a, z) => (a.gasto - a.normal) - (z.gasto - z.normal))[0];
    $('#conselho').replaceChildren(el('div', { className: 'fala bom' }, el('div', {}, el('h2', {}, 'Os gastos do dia a dia estão sob controle'), el('p', {}, b ? `O melhor até agora é ${b.nome.toLowerCase()}: ${reais(b.gasto)}, e o normal de um mês é ${curto0(b.normal)}.` : 'Quando algo passar do normal, eu aviso aqui.')))); }
  const usa = P.filter(p => p.limite || p.gasto > 0 || p.normal > 0).sort((a, b) => !!b.limite - !!a.limite || (a.limite ? b.gasto / b.limite - a.gasto / a.limite : b.gasto - a.gasto));
  $('#txtPotes').textContent = com.length ? 'Cada pote esvazia conforme o dinheiro é gasto. No dia 1º, todos enchem de novo.' : 'Escolha quanto pode gastar em cada coisa. O pote esvazia conforme o dinheiro é gasto, e o celular avisa antes de acabar.';
  $('#montar').textContent = com.length ? 'Ajustar os potes' : 'Montar meus potes'; $('#montar').className = com.length ? '' : 'pri'; $('#montar').onclick = () => abrirTodos(P);
  $('#potes').replaceChildren(...usa.map(cartaoPote));
  $('#cxMais').hidden = C.length < 2;
  $('#mais3').replaceChildren(...C.slice(1, 4).map(c => el('div', { className: 'linhaC ' + c.tom }, el('div', {}, el('b', {}, c.tit), el('p', {}, c.txt)), botao(c.p.limite ? 'Ver o pote' : 'Colocar limite', () => abrirPote(c.p)))));
  const saldo = E.contas.filter(c => c.type === 'BANK').reduce((s, c) => s + c.balance, 0), I = E.previsao[0]?.itens || [], falta = t => I.filter(i => i.tipo === t && i.estado !== 'ok').reduce((s, i) => s + Math.max(0, i.valor - i.feito), 0);
  const c = (r, v, cls) => el('div', { className: cls || '' }, el('span', {}, r), el('b', {}, reais(v)));
  $('#mesmo').replaceChildren(c('Tem nas contas agora', saldo), c('Ainda deve entrar', falta('renda')), c('Ainda falta pagar', falta('conta')));
}
// Um pote
function abrirPote(p) {
  const d = $('#pt'), val = el('output', { className: 'num' }), efeito = el('p', { className: 'efeito' }), max = Math.max(200, arred(Math.max(p.normal, p.gasto, p.limite) * 1.5)), r = el('input', { type: 'range', min: 10, max, step: 10 }); r.value = p.limite || p.sugere || 100; r.setAttribute('aria-label', 'Limite por mês');
  const mexe = () => { const v = Number(r.value), dif = p.normal - v; val.textContent = curto0(v) + ' por mês';
    efeito.textContent = [p.normal > 30 ? Math.abs(dif) < 10 ? 'É o que já costuma gastar.' : dif > 0 ? `Guarda ${curto0(dif)} por mês em relação ao normal.` : `É ${curto0(-dif)} acima do normal.` : '', p.porCompra > 0 ? `Dá para umas ${Math.max(1, Math.floor(v / p.porCompra))} compras de ${curto0(p.porCompra)}.` : '', p.gasto > v ? `Neste mês já passou ${curto0(p.gasto - v)}, então vale de verdade a partir do dia 1º.` : ''].filter(Boolean).join(' '); };
  r.oninput = mexe; mexe();
  const err = el('p', { className: 'erro', role: 'alert' }), salvar = async (v, b) => { b.disabled = true; try { mostrar(await api('potes', { potes: { [p.id]: v } })); d.close(); avisar(v ? `Pote de ${p.nome} em ${curto0(v)} por mês.` : `Limite de ${p.nome} retirado.`); } catch (e) { err.textContent = e.conhecido ? e.message : 'Sem internet. Tente de novo.'; b.disabled = false; } };
  d.replaceChildren(el('h2', {}, p.nome), el('p', { className: 'sub' }, p.normal > 30 ? `O normal é gastar ${curto0(p.normal)} por mês.` : 'Ainda não há meses suficientes para saber o normal.'), poteBarras(p), el('p', { className: 'rot' }, 'Quanto pode gastar?'), val, r, efeito, err,
    el('div', { className: 'fim' }, el('button', { onclick: () => d.close() }, 'Voltar'), p.limite ? el('button', { onclick: e => salvar(0, e.currentTarget) }, 'Tirar limite') : null, el('button', { className: 'pri', onclick: e => salvar(Number(r.value), e.currentTarget) }, 'Salvar limite')),
    el('button', { className: 'link', onclick: () => { d.close(); verCompras(p); } }, `Ver as ${p.n} compras deste mês`));
  d.showModal();
}
// Todos de uma vez, já com uma sugestão
function abrirTodos(P) {
  const d = $('#pt'), L = P.filter(p => p.limite || p.sugere), v = new Map(L.map(p => [p.id, p.limite || (E.potes.some(x => x.limite) ? 0 : p.sugere)])), soma = el('p', { className: 'efeito' }), err = el('p', { className: 'erro', role: 'alert' });
  const conta = () => { const on = L.filter(p => v.get(p.id)), dif = on.reduce((s, p) => s + p.normal - v.get(p.id), 0); soma.textContent = !on.length ? 'Nenhum pote com limite.' : `${on.length} ${on.length === 1 ? 'pote' : 'potes'}, ${curto0(on.reduce((s, p) => s + v.get(p.id), 0))} por mês.` + (dif > 9 ? ` São ${curto0(dif)} a menos do que o normal.` : ''); };
  const linha = p => { const o = el('output'), passo = p.sugere >= 300 ? 50 : 10, poe = n => { v.set(p.id, Math.max(0, n)); o.textContent = v.get(p.id) ? curto0(v.get(p.id)) : 'Sem limite'; conta(); }, bt = (t, s, f) => { const b = el('button', { onclick: f }, t); b.setAttribute('aria-label', `${s} ${p.nome}`); return b; }; poe(v.get(p.id));
    return el('div', { className: 'passo' }, el('div', {}, el('b', {}, p.nome), el('small', {}, p.normal > 30 ? `Normal: ${curto0(p.normal)}` : `Este mês: ${curto0(p.gasto)}`)), el('div', { className: 'mm' }, bt('−', 'Diminuir', () => poe(Math.ceil(v.get(p.id) / passo) * passo - passo)), o, bt('+', 'Aumentar', () => poe(v.get(p.id) ? Math.floor(v.get(p.id) / passo) * passo + passo : p.sugere || passo)))); };
  d.replaceChildren(el('h2', {}, 'Quanto pode gastar em cada coisa?'), el('p', { className: 'sub' }, 'Já deixei uma sugestão um pouco abaixo do normal. Mude o que quiser.' + (Number(E.hoje.slice(8)) > 14 ? ' Como o mês já está adiantado, alguns potes começam vazios e enchem no dia 1º.' : '')), ...L.map(linha), soma, err,
    el('div', { className: 'fim' }, el('button', { onclick: () => d.close() }, 'Voltar'), el('button', { className: 'pri', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { mostrar(await api('potes', { potes: Object.fromEntries(v) })); d.close(); scrollTo(0, 0); avisar('Potes salvos.'); } catch (x) { err.textContent = x.conhecido ? x.message : 'Sem internet. Tente de novo.'; b.disabled = false; } } }, 'Salvar potes')));
  conta(); d.showModal();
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
// Pizza: a maior fatia começa no alto. A porcentagem só entra na fatia onde cabe; a lista ao lado traz todas.
const escuro = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return r * .299 + g * .587 + b * .114 < 120; };
function pizza(G, total) {
  G = G.filter(x => x.v > 0); const soma = G.reduce((s, x) => s + x.v, 0) || 1;
  const s = sv('svg', { viewBox: '0 0 240 240', role: 'group', 'aria-label': 'Gastos por grupo' }), R = 112, xy = (a, r) => [120 + r * Math.sin(a * 2 * Math.PI), 120 - r * Math.cos(a * 2 * Math.PI)].map(n => n.toFixed(2)).join(' '); let ang = 0;
  for (const x of G) {
    const f = x.v / soma, cor = corDe(x.nome), fim = ang + f, ir = () => { grupo = x.nome; gastos(); };
    const forma = G.length === 1 ? sv('circle', { cx: 120, cy: 120, r: R, class: 'fatia', fill: cor }) : sv('path', { class: 'fatia', fill: cor, d: `M120 120L${xy(ang, R)}A${R} ${R} 0 ${f > .5 ? 1 : 0} 1 ${xy(fim, R)}Z` });
    s.append(clicavel(forma, `${x.nome}\n${reais(x.v)} (${Math.round(f * 100)}%)`, ir));
    if (f >= .06) { const [tx, ty] = xy(ang + f / 2, G.length === 1 ? 0 : R * .68).split(' '); s.append(sv('text', { x: tx, y: Number(ty) + 5, 'text-anchor': 'middle', class: 'pct' + (escuro(cor) ? ' cl' : '') }, Math.round(f * 100) + '%')); }
    ang = fim;
  }
  $('#rosca').replaceChildren(s); $('#totPizza').textContent = reais(total);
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
  grafico($('#grafMeses'), D, [{ k: 'e', nome: 'Entrou' }, { k: 'g', nome: 'Gastou' }], 'linha', m => m === mes, m => { mes = m; irGastos(); });
  $('#tabMeses').replaceChildren(tabela(['Mês', 'Entrou', 'Gastou', 'Diferença'], D.toReversed().map(d => [mesCurto(d.m), reais(d.e), reais(d.g), reais(d.e - d.g)])));
}

// ---------- gastos ----------
function gastos() {
  const j = janela(per), B = base().filter(t => t.tipo === 'despesa'), noPer = entre(B, j.de, j.ate), refaz = () => { mostra = 40; gastos(); };
  $('#periodos').replaceChildren(...[[1, 'Só este mês'], [3, '3 meses'], [6, '6 meses'], [12, '12 meses']].map(([n, t]) => aperta(el('button', { onclick: () => { per = n; refaz(); } }, t), per === n)));
  const chip = (nome, v, on, f, cor) => { const q = cor && el('i', { className: 'q' }); if (q) q.style.background = cor; return aperta(el('button', { onclick: f }, q || null, el('span', {}, nome), el('b', {}, curto0(v))), on); };
  const T = juntar(noPer.filter(t => (!pote || t.pote === pote) && (!grupo || grupoDe(t) === grupo)), tipoDe); for (const n of tipos) if (!T.some(x => x.nome === n)) T.push({ nome: n, v: 0 });
  const V = todosTipos || T.length <= 9 ? T : T.filter((x, i) => i < 7 || tipos.has(x.nome) || ['iFood', '99Food'].includes(x.nome));
  $('#fTipos').replaceChildren(...V.map(x => chip(x.nome, x.v, tipos.has(x.nome), () => { tipos.has(x.nome) ? tipos.delete(x.nome) : tipos.add(x.nome); refaz(); })),
    ...(T.length > V.length || todosTipos && T.length > 9 ? [el('button', { className: 'link', onclick: () => { todosTipos = !todosTipos; gastos(); } }, todosTipos ? 'Ver menos' : `Ver mais ${T.length - V.length}`)] : []));
  $('#limpar').hidden = !(pote || grupo || tipos.size || $('#busca').value || $('#fBanco').value || per > 1);

  const X = noPer.filter(passa), total = X.reduce((s, t) => s + t.valor, 0), n = X.filter(t => t.valor > 0).length, oque = tipos.size ? eLista([...tipos]) : grupo || E.potes.find(p => p.id === pote)?.nome || '';
  const solto = !oque && !$('#busca').value.trim(), GG = solto ? juntar(X, grupoDe) : []; $('#cxRosca').hidden = !solto; $('#cxParte').hidden = solto; $('#titTipos').textContent = grupo || pote ? `O que tem em ${oque}` : 'Some o que quiser';
  if (solto) { pizza(GG, total); $('#grupos').replaceChildren(...GG.map(x => { const q = el('i', { className: 'q' }); q.style.background = corDe(x.nome); return el('button', { className: 'gru', onclick: () => { grupo = x.nome; refaz(); scrollTo(0, 0); } }, q, el('b', {}, x.nome), el('b', {}, curto0(x.v))); })); }
  const antes = entre(B, j.deA, j.ateA).filter(passa).reduce((s, t) => s + t.valor, 0), todo = entre(E.lancamentos.filter(t => meu(t) && t.tipo === 'despesa'), j.de, j.ate).reduce((s, t) => s + t.valor, 0);
  const b = $('#fBanco').value, q = $('#busca').value.trim(), dado = (r, v) => el('div', {}, el('span', {}, r), el('b', {}, v));
  $('#resultado').replaceChildren(el('p', { className: 'rot' }, `${quemGasta()}${oque ? ' com ' + oque : ''} ${nomePer()}${b ? ', ' + b : ''}${q ? `, buscando “${q}”` : ''}`), el('p', { className: 'num' }, reais(total)),
    temAntes(j) && (total || antes) ? el('p', { className: 'sub' }, compara(total, antes, per) + '.') : '',
    el('div', { className: 'dados' }, dado('Número de compras', String(n)), dado('Cada compra, em média', reais(n ? total / n : 0)), per > 1 ? dado('Média por mês', reais(total / per)) : null, total !== todo && todo > 0 ? dado('Do total gasto', Math.round(total / todo * 100) + '%') : null));
  const P = Map.groupBy(B.filter(passa), t => t.data.slice(0, 7)), deM = j.de.slice(0, 7);
  $('#titMeses').textContent = (oque || 'Gastos') + ', mês a mês';
  grafico($('#grafGastos'), doze(m => ({ g: Math.max(0, somar(P.get(m) || [], 'despesa')) })), [{ k: 'g', nome: 'Gastou' }], 'barra', m => m >= deM && m <= mes, m => { mes = m; per = 1; mostra = 40; desenhar(); });
  const barras = (l, cor, clique) => l.length ? l.map(x => { const i = el('i'); i.style.width = x.v / l[0].v * 100 + '%'; if (cor) i.style.background = cor(x);
    return el('button', { className: 'cat', onclick: () => clique(x.nome) }, el('span', {}, el('span', {}, x.nome), el('span', {}, el('b', {}, reais(x.v)), ` ${x.n}x`)), el('div', { className: 'barra' }, i)); }) : [el('p', { className: 'vazio' }, 'Nenhum gasto com esses filtros.')];
  const porTipo = 1;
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
const mesCurto = m => dataBR(m + '-01', { month: 'short', year: '2-digit' }).replace('.', '').replace(' de ', '/');
const tabela = (cab, linhas) => { const lin = (t, c) => el('tr', {}, ...c.map(x => el(t, {}, x))); return el('div', { className: 'rola' }, el('table', {}, lin('th', cab), ...linhas.map(l => lin('td', l)))); };
const grupoTit = (a, b) => el('p', { className: 'grupo' }, el('b', {}, a), el('span', {}, b));
function agenda() {
  const P = E.previsao; $('#agenda').hidden = $('#cxProx').hidden = !P.some(p => p.itens.length); if ($('#agenda').hidden) return;
  agI = Math.min(Math.max(agI, 0), P.length - 1);
  const { mes: m, itens } = P[agI]; $('#agMes').textContent = nomeMes(m); $('#agAnt').disabled = !agI; $('#agProx').disabled = agI === P.length - 1;
  const soma = (l, f) => l.reduce((s, i) => s + f(i), 0);
  const lado = (tipo, titulo, txt) => {
    const l = itens.filter(i => i.tipo === tipo), n = l.filter(i => i.estado === 'ok').length, quando = nomeMes(m).split(' ')[0].toLowerCase();
    const frase = tipo === 'conta' ? (n === l.length ? `Tudo pago em ${quando}` : n ? `${n} de ${l.length} já pagas` : `${l.length} contas para pagar`) : n === l.length ? `Tudo recebido em ${quando}` : n ? `${n} de ${l.length} já entraram` : `${l.length} para receber`;
    return [el('h4', {}, titulo), el('p', { className: 'placar' + (l.length && n === l.length ? ' feito' : '') }, frase), ...l.map(i => el('div', { className: 'item ' + i.estado }, bolinha(i.estado === 'ok'),
      el('div', {}, el('p', {}, i.nome), el('p', { className: 'sub' }, txt[i.estado](i))),
      el('span', { className: 'v' }, (i.estimado && i.estado !== 'ok' ? 'cerca de ' : '') + reais(i.estado === 'ok' ? i.feito : i.valor))))];
  };
  const dia = i => 'dia ' + Number(i.data.slice(8)), menosQue = i => !i.estimado && i.valor - i.feito > 50 ? `, o previsto era ${reais(i.valor)}` : '';
  $('#agContas').replaceChildren(...lado('conta', 'Você paga', { ok: i => 'Pago' + menosQue(i), parte: i => `Pago ${reais(i.feito)} até agora`, falta: i => `Era ${dia(i)} e não achei o pagamento`, espera: i => 'Vence ' + dia(i) }));
  $('#agRendas').replaceChildren(...lado('renda', 'Você recebe', { ok: () => 'Recebido', parte: i => `Chegou ${reais(i.feito)} até agora`, falta: i => `Era ${dia(i)} e ainda não chegou`, espera: i => 'Chega ' + dia(i) }));
  const conta = x => { const c = soma(x.filter(i => i.tipo === 'conta'), i => i.valor), r = soma(x.filter(i => i.tipo === 'renda' && !i.incerto), i => i.valor), t = soma(x.filter(i => i.incerto), i => i.valor); return { c, r, t }; };
  const { c, r, t } = conta(itens), v = r + t - c;
  $('#agSaldo').hidden = !agI; $('#agSaldo').textContent = `Neste mês ${v < 0 ? 'faltam' : 'sobram'} ${curto0(Math.abs(v))}${t ? `, contando ${curto0(t)} do Felipe, que pode variar` : ''}.`;
  proximos(P, conta);
}
const nomeSo = m => nomeMes(m).split(' ')[0].toLowerCase(), junta = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l.at(-1) : l[0];
// Um mês por linha, com um número só (o que sobra) e o que muda em relação ao mês anterior.
function proximos(P, conta) {
  const L = P.slice(1).map((p, i) => {
    const k = conta(p.itens), rendas = x => new Set(x.itens.filter(r => r.tipo === 'renda').map(r => r.nome.split(',')[0])), a = rendas(P[i]), b = rendas(p), v = k.r + k.t - k.c;
    return { mes: p.mes, i: i + 1, v, incerto: k.t, tom: v < 0 ? 'ruim' : v < 500 ? 'olho' : 'bom', acabou: E.parcelas.filter(x => somaMes(x.fim, 1) === p.mes).map(x => x.nome), saiu: [...a].filter(n => !b.has(n)), entrou: [...b].filter(n => !a.has(n)) };
  }), max = Math.max(...L.map(l => Math.abs(l.v)), 1), q = L.find(l => l.tom !== 'bom');
  $('#fraseProx').textContent = !q ? 'Pelo que já está combinado, sobra dinheiro em todos os meses.' : q.i === 1 ? `${nomeMes(q.mes).split(' ')[0]} já fica apertado.` : `Até ${nomeSo(somaMes(q.mes, -1))} sobra dinheiro. Em ${nomeSo(q.mes)} começa a apertar.`;
  const linha = l => {
    const barra = el('i'); barra.style.width = Math.max(2, Math.abs(l.v) / max * 100) + '%';
    const muda = [l.acabou.length && 'Você não paga mais: ' + junta(l.acabou), l.entrou.length && 'Entra a mais: ' + junta(l.entrou), l.saiu.length && 'Não entra mais: ' + junta(l.saiu)].filter(Boolean);
    return el('button', { className: 'pm ' + l.tom, onclick: () => { agI = l.i; agenda(); $('#agenda').scrollIntoView({ behavior: 'smooth' }); } },
      el('span', { className: 'pmT' }, el('b', {}, nomeMes(l.mes).replace(' de ', ' ')), el('strong', {}, (l.v < 0 ? 'Faltam ' : 'Sobram ') + curto0(Math.abs(l.v)))), el('span', { className: 'barra' }, barra), ...muda.map(t => el('small', {}, t)));
  };
  const t = L.find(l => l.incerto)?.incerto;
  $('#comp').replaceChildren(...L.slice(0, 6).map(linha), ...(L.length > 6 ? [el('details', {}, el('summary', {}, 'Ver os outros meses'), ...L.slice(6).map(linha))] : []),
    el('p', { className: 'sub' }, `Sobra é o que entra menos as contas do mês${t ? `. Já conta ${curto0(t)} do Felipe, que pode variar` : ''}. Toque em um mês para ver as contas dele.`));
}
const bolinha = ok => { const b = el('span', { className: 'bola' + (ok ? ' ok' : '') }, ok ? '✓' : ''); b.setAttribute('aria-hidden', 'true'); return b; };
function parcelas() {
  const P = E.parcelas.filter(p => p.resta > 0), fora = E.parcelas.filter(p => !p.resta && p.fim >= somaMes(E.hoje.slice(0, 7), -1)); $('#aPagar').hidden = !P.length && !fora.length;
  $('#parc').replaceChildren(...P.toSorted((a, b) => (a.fim < b.fim ? -1 : a.fim > b.fim ? 1 : 0)).map(p => {
    const M = Array.from({ length: p.vezes }, (_, i) => somaMes(p.fim, i + 1 - p.vezes)), falta = p.abertos.length;
    return el('div', { className: 'parc' }, el('div', {}, el('h4', {}, p.nome), el('b', {}, reais(p.valor) + ' por mês')), el('p', { className: 'sub' }, p.grupo),
      el('p', { className: 'ate' }, `${falta === 1 ? 'Só falta uma: a última é em' : 'A última é em'} ${nomeMes(p.fim).toLowerCase()}. `, el('span', {}, `Em ${nomeSo(somaMes(p.fim, 1))} você já não paga mais.`)),
      ...[...Map.groupBy(M, m => m.slice(0, 4))].map(([ano, ms]) => el('div', { className: 'ano' }, el('p', { className: 'rot' }, ano), el('ul', {}, ...ms.map(m => { const ok = !p.abertos.includes(m); return el('li', { className: ok ? 'ok' : '', ariaLabel: `${nomeSo(m)}: ${ok ? 'pago' : 'falta pagar'}` }, bolinha(ok), nomeSo(m)); })))));
  }), ...(fora.length ? [el('p', { className: 'acabou' }, bolinha(true), `Já acabou: ${junta(fora.map(p => `${p.nome}, em ${nomeSo(p.fim)}`))}`)] : []));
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
