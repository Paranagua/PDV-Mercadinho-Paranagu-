export interface NfeItemParsed {
  nItem: string;
  codigo_fornecedor: string;
  codigo_barras: string;
  nome_produto: string;
  ncm: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
  numero_lote?: string;
  data_validade?: string;
}

export interface NfeDuplicataParsed {
  numero: string;
  data_vencimento: string;
  valor: number;
}

export interface NfeParsed {
  chave_nfe: string;
  numero_nota: string;
  serie_nota: string;
  data_emissao: string;
  emitente: {
    cnpj: string;
    razao_social: string;
    nome_fantasia: string;
    inscricao_estadual: string;
    telefone: string;
    endereco: string;
  };
  totais: {
    valor_produtos: number;
    valor_frete: number;
    valor_desconto: number;
    valor_total: number;
  };
  itens: NfeItemParsed[];
  duplicatas: NfeDuplicataParsed[];
}

function getTagText(parent: Element | Document | null | undefined, tagName: string): string {
  if (!parent) return '';
  const els = parent.getElementsByTagName(tagName);
  if (els && els.length > 0) {
    return (els[0].textContent || '').trim();
  }
  return '';
}

function getDirectChildByTag(parent: Element, tagName: string): Element | null {
  const els = parent.getElementsByTagName(tagName);
  return els && els.length > 0 ? els[0] : null;
}

function parseNum(value: string): number {
  const num = parseFloat((value || '').replace(',', '.'));
  return isNaN(num) ? 0 : num;
}

function formatCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 14) {
    return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  return raw;
}

function normalizeEan(ean: string, fallbackCode: string): string {
  const clean = (ean || '').trim().toUpperCase();
  if (!clean || clean === 'SEM GTIN' || clean === 'SEMGTIN' || clean === '0') {
    return fallbackCode.trim() || `NFE-${Date.now()}`;
  }
  return ean.trim();
}

export function parseNfeXml(xmlString: string): NfeParsed {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');

  const parseError = doc.getElementsByTagName('parsererror');
  if (parseError && parseError.length > 0) {
    throw new Error('O arquivo selecionado não é um XML válido de NF-e.');
  }

  const infNFe = doc.getElementsByTagName('infNFe')[0];
  if (!infNFe) {
    throw new Error(
      'Estrutura de NF-e (<infNFe>) não encontrada. Verifique se o XML é uma Nota Fiscal Eletrônica (modelo 55).'
    );
  }

  const rawId = infNFe.getAttribute('Id') || '';
  const chaveNfeFromId = rawId.replace(/^NFe/i, '').trim();
  const chaveProt = getTagText(doc, 'chNFe');
  const chave_nfe = chaveProt || chaveNfeFromId;

  const ide = getDirectChildByTag(infNFe, 'ide');
  const numero_nota = getTagText(ide, 'nNF');
  const serie_nota = getTagText(ide, 'serie') || '1';
  const dhEmiRaw = getTagText(ide, 'dhEmi') || getTagText(ide, 'dEmi');
  const data_emissao = dhEmiRaw ? dhEmiRaw.slice(0, 10) : new Date().toISOString().slice(0, 10);

  if (!numero_nota) {
    throw new Error('Número da NF-e (<nNF>) não encontrado no XML.');
  }

  const emit = getDirectChildByTag(infNFe, 'emit');
  const enderEmit = emit ? getDirectChildByTag(emit, 'enderEmit') : null;
  const razao_social = getTagText(emit, 'xNome') || 'Fornecedor NF-e';
  const nome_fantasia = getTagText(emit, 'xFant') || razao_social;
  const cnpj = formatCnpj(getTagText(emit, 'CNPJ') || getTagText(emit, 'CPF'));
  const inscricao_estadual = getTagText(emit, 'IE');
  const telefone = getTagText(enderEmit, 'fone');
  const xLgr = getTagText(enderEmit, 'xLgr');
  const nro = getTagText(enderEmit, 'nro');
  const xBairro = getTagText(enderEmit, 'xBairro');
  const xMun = getTagText(enderEmit, 'xMun');
  const uf = getTagText(enderEmit, 'UF');
  const endereco = [xLgr, nro, xBairro, xMun && uf ? `${xMun}-${uf}` : xMun]
    .filter(Boolean)
    .join(', ');

  const totalEl = getDirectChildByTag(infNFe, 'total');
  const icmsTot = totalEl ? getDirectChildByTag(totalEl, 'ICMSTot') : null;
  const valor_produtos = parseNum(getTagText(icmsTot, 'vProd'));
  const valor_frete = parseNum(getTagText(icmsTot, 'vFrete'));
  const valor_desconto = parseNum(getTagText(icmsTot, 'vDesc'));
  const valor_total = parseNum(getTagText(icmsTot, 'vNF')) || valor_produtos + valor_frete - valor_desconto;

  const detElements = infNFe.getElementsByTagName('det');
  const itens: NfeItemParsed[] = [];

  for (let i = 0; i < detElements.length; i++) {
    const det = detElements[i];
    const prod = getDirectChildByTag(det, 'prod');
    if (!prod) continue;

    const cProd = getTagText(prod, 'cProd');
    const cEAN = getTagText(prod, 'cEAN') || getTagText(prod, 'cEANTrib');
    const xProd = getTagText(prod, 'xProd');
    const ncm = getTagText(prod, 'NCM');
    const uCom = (getTagText(prod, 'uCom') || 'UN').toUpperCase().slice(0, 10);
    const qCom = parseNum(getTagText(prod, 'qCom'));
    const vUnCom = parseNum(getTagText(prod, 'vUnCom'));
    const vProd = parseNum(getTagText(prod, 'vProd')) || Number((qCom * vUnCom).toFixed(2));

    // Rastreabilidade opcional (<rastro>) de lote e validade
    const rastro = getDirectChildByTag(prod, 'rastro');
    const numero_lote = rastro ? getTagText(rastro, 'nLote') : '';
    const data_validade = rastro ? getTagText(rastro, 'dVal').slice(0, 10) : '';

    itens.push({
      nItem: det.getAttribute('nItem') || String(i + 1),
      codigo_fornecedor: cProd,
      codigo_barras: normalizeEan(cEAN, cProd),
      nome_produto: xProd || `Item ${i + 1}`,
      ncm,
      unidade: uCom,
      quantidade: qCom > 0 ? qCom : 1,
      preco_unitario: vUnCom > 0 ? vUnCom : qCom > 0 ? vProd / qCom : vProd,
      subtotal: vProd,
      numero_lote: numero_lote || undefined,
      data_validade: data_validade || undefined,
    });
  }

  if (itens.length === 0) {
    throw new Error('Nenhum item (<det>) encontrado nesta NF-e.');
  }

  const cobrEl = getDirectChildByTag(infNFe, 'cobr');
  const dupElements = cobrEl ? cobrEl.getElementsByTagName('dup') : null;
  const duplicatas: NfeDuplicataParsed[] = [];
  if (dupElements) {
    for (let i = 0; i < dupElements.length; i++) {
      const dup = dupElements[i];
      const nDup = getTagText(dup, 'nDup') || String(i + 1);
      const dVenc = getTagText(dup, 'dVenc').slice(0, 10);
      const vDup = parseNum(getTagText(dup, 'vDup'));
      if (dVenc && vDup > 0) {
        duplicatas.push({ numero: nDup, data_vencimento: dVenc, valor: vDup });
      }
    }
  }

  return {
    chave_nfe,
    numero_nota,
    serie_nota,
    data_emissao,
    emitente: {
      cnpj,
      razao_social,
      nome_fantasia,
      inscricao_estadual,
      telefone,
      endereco,
    },
    totais: {
      valor_produtos,
      valor_frete,
      valor_desconto,
      valor_total,
    },
    itens,
    duplicatas,
  };
}
