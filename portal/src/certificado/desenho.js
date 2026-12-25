// @ts-nocheck
/* Desenho do certificado da Legitt, copiado SEM MUDANÇAS do aplicativo atual
   (index.html, ramo main). Não redesenhar: os certificados emitidos no portal
   precisam sair idênticos aos do aplicativo. Para atualizar, rode
   portal/ferramentas/copiar-desenho.py. */
const INK = "#0D0D0C";
const PAPER = "#FFFFFF";
const CANVAS_BG = "#F1F1EF";
const HAIR = "#DCDAD5";
const MUTED = "#7A7A73";
const OXBLOOD = "#8C1E14";
const VERDE = "#14562F";
const GEO = "Futura, 'Century Gothic', 'Avenir Next', 'Avenir', 'Nunito Sans', 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Roboto Mono', monospace";
/* Formato da imagem: retrato 4:5, o que melhor abre no celular */
const IMG_W = 1080;
const IMG_H = 1350;
const DPR = 2;
/* ==========================================================================
   Wordmark "legitt" — mesmo desenho na interface (SVG) e na imagem (canvas)
   ========================================================================== */
const MARCA_TRACOS = [
    "M20 55 L20 200",
    "M52.5 150 L152.5 150",
    "M152.5 150 A50 50 0 1 0 137.9 185.4",
    "M178.5 150 A50 50 0 1 0 278.5 150 A50 50 0 1 0 178.5 150",
    "M278.5 100 L278.5 225 A55 55 0 0 1 215 262",
    "M311 100 L311 200",
    "M367.5 70 L367.5 180 A20 20 0 0 0 387.5 200",
    "M343.5 100 L391.5 100",
    "M441.5 70 L441.5 180 A20 20 0 0 0 461.5 200",
    "M417.5 100 L465.5 100",
];
const MARCA_PONTO = { x: 311, y: 62, r: 9 };
const MARCA_TRACO = 13;
const MARCA_CAIXA = { x: 13.5, y: 48.5, w: 458.5, h: 220 };
const MARCA_PROP = MARCA_CAIXA.w / MARCA_CAIXA.h;
function marcaNoCanvas(ctx, x, y, alturaVisual, cor, alpha = 1) {
    const s = alturaVisual / MARCA_CAIXA.h;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x - MARCA_CAIXA.x * s, y - MARCA_CAIXA.y * s);
    ctx.scale(s, s);
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    ctx.lineWidth = MARCA_TRACO;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    MARCA_TRACOS.forEach((d) => ctx.stroke(new Path2D(d)));
    ctx.beginPath();
    ctx.arc(MARCA_PONTO.x, MARCA_PONTO.y, MARCA_PONTO.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return MARCA_CAIXA.w * s;
}
const marcaLargura = (alturaVisual) => alturaVisual * MARCA_PROP;
/* ==========================================================================
   Utilidades
   ========================================================================== */
const B32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function novoId() {
    const y = new Date().getFullYear();
    let s = "";
    const buf = new Uint8Array(6);
    window.crypto.getRandomValues(buf);
    for (let i = 0; i < 6; i++)
        s += B32[buf[i] % 32];
    return `LGT-${y}-${s}`;
}
const hoje = () => new Date().toISOString().slice(0, 10);
function addMeses(iso, meses) {
    const d = new Date(iso + "T12:00:00");
    const dia = d.getDate();
    d.setMonth(d.getMonth() + meses);
    if (d.getDate() < dia)
        d.setDate(0);
    return d.toISOString().slice(0, 10);
}
function fmtData(iso) {
    if (!iso)
        return "—";
    const [a, m, d] = iso.split("-");
    return `${d}/${m}/${a}`;
}
const VEREDITOS = {
    autentico: { rotulo: "Autêntico", cor: VERDE, curto: "AUTÊNTICO" },
    inautentico: { rotulo: "Não autêntico", cor: OXBLOOD, curto: "NÃO AUTÊNTICO" },
};
const CATEGORIAS = [
    "Tênis", "Camiseta", "Camisa", "Moletom", "Jaqueta", "Calça",
    "Bermuda", "Shorts", "Meia", "Boné", "Bolsa", "Mochila", "Cinto", "Óculos",
    "Polo", "Casaco", "Sandália", "Chinelo", "Babuche", "Sapato", "Sapatênis", "Bota", "Carteira", "Gorro", "Cachecol", "Lenço", "Suéter", "Cardigã", "Colete", "Roupa íntima",
];
const MODELOS = [
    "Básico", "Clássico", "Retrô", "Premium", "Edição limitada", "Colaboração", "Coleção sazonal",
];
const CONSERVACAO = [
    "Novo, sem uso",
    "Excelente — sinais mínimos de uso",
    "Bom — sinais leves de uso",
    "Regular — sinais visíveis de uso",
    "Ruim — desgaste acentuado",
];
const PONTOS = [
    "costura", "etiqueta interna", "etiqueta de composição", "material", "solado",
    "entressola", "logotipo", "estampa", "aviamentos", "numeração", "acabamento", "embalagem",
];
/* Quando o parecer é negativo, a mesma área passa a registrar o que não bate */
const IRREGULARIDADES = [
    "costura irregular", "etiqueta divergente", "composição incompatível",
    "material fora do padrão", "solado divergente", "logotipo desproporcional",
    "tipografia divergente", "estampa desalinhada", "aviamentos de baixa qualidade",
    "numeração inexistente", "acabamento grosseiro", "embalagem divergente",
];
const METODOS = [
    "Análise digital por fotografias",
    "Análise digital em alta resolução",
    "Análise digital comparativa com peça de referência",
    "Análise digital documental",
];
const RESPONSAVEIS = ["Davi Lacerda", "João Vitor Morais"];
/* Presets: uma marca preenche categoria, materiais e pontos de praxe */
const PRESETS = {
    "Comme des Garçons": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["etiqueta interna", "numeração", "logotipo", "estampa", "costura", "etiqueta de composição"],
        modelos: ["PLAY Heart", "PLAY x Converse|Tênis|Lona", "Shirt|Camisa|Algodão", "Homme Plus"] },
    "Ralph Lauren": { categoria: "Camisa", materiais: "Algodão",
        pontos: ["logotipo", "etiqueta interna", "etiqueta de composição", "costura", "acabamento", "aviamentos"],
        modelos: ["Polo Pony|Polo|Piquet de algodão", "Big Pony|Polo|Piquet de algodão", "Oxford", "Cable Knit|Suéter|Algodão", "Polo Bear|Suéter|Algodão"] },
    "Golden Goose": { categoria: "Tênis", materiais: "Couro e camurça",
        pontos: ["solado", "entressola", "costura", "material", "logotipo", "numeração", "acabamento"],
        modelos: ["Super-Star", "Ball Star", "Mid Star", "Hi Star", "Purestar"] },
    "Moncler": { categoria: "Jaqueta", materiais: "Nylon e penas",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material", "numeração"],
        modelos: ["Maya", "Montclar", "Karakorum", "Grenoble", "Colete|Colete|Nylon e penas"] },
    "Louis Vuitton": { categoria: "Bolsa", materiais: "Canvas revestido e couro",
        pontos: ["logotipo", "aviamentos", "costura", "material", "numeração", "acabamento", "etiqueta interna"],
        modelos: ["Neverfull", "Speedy", "Keepall", "Alma", "Pochette Métis", "OnTheGo", "Multi Pochette", "LV Trainer|Tênis|Couro", "Carteira|Carteira|Canvas revestido"] },
    "Gucci": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["GG Marmont", "Dionysus", "Jackie 1961", "Horsebit 1955", "Ophidia", "Ace|Tênis|Couro", "Rhyton|Tênis|Couro", "Cinto GG|Cinto|Couro"] },
    "Prada": { categoria: "Bolsa", materiais: "Nylon e couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Re-Edition 2005", "Re-Nylon", "Galleria", "Cleo", "America's Cup|Tênis|Couro e tela", "Cloudbust|Tênis|Malha"] },
    "Balenciaga": { categoria: "Tênis", materiais: "Couro e malha",
        pontos: ["solado", "logotipo", "costura", "material", "numeração", "acabamento"],
        modelos: ["Triple S", "Track", "Speed", "3XL", "Defender", "Runner", "Hourglass|Bolsa|Couro", "Le Cagole|Bolsa|Couro", "Moletom Logo|Moletom|Algodão"] },
    "Dior": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Lady Dior", "Saddle", "Book Tote|Bolsa|Lona bordada", "Caro", "B23|Tênis|Lona", "B30|Tênis|Malha", "B27|Tênis|Couro"] },
    "Bottega Veneta": { categoria: "Bolsa", materiais: "Couro trançado",
        pontos: ["material", "costura", "acabamento", "aviamentos", "etiqueta interna", "numeração"],
        modelos: ["Jodie", "Cassette", "Andiamo", "Pouch", "Arco", "Puddle|Bota|Borracha"] },
    "Saint Laurent": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Loulou", "Kate", "Sac de Jour", "Le 5 à 7", "Niki", "Envelope", "Court Classic|Tênis|Couro"] },
    "Burberry": { categoria: "Casaco", materiais: "Gabardine de algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Trench Kensington", "Trench Chelsea", "Check|Camisa|Algodão", "Cachecol Check|Cachecol|Cashmere"] },
    "Hermès": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["material", "costura", "acabamento", "aviamentos", "logotipo", "numeração"],
        modelos: ["Birkin", "Kelly", "Constance", "Picotin", "Evelyne", "Garden Party", "Oran|Sandália|Couro", "Chypre|Sandália|Couro", "Cinto H|Cinto|Couro"] },
    "Chanel": { categoria: "Bolsa", materiais: "Couro matelassê",
        pontos: ["logotipo", "aviamentos", "costura", "material", "numeração", "etiqueta interna"],
        modelos: ["Classic Flap", "Boy", "2.55", "Chanel 22", "Wallet on Chain", "Deauville|Bolsa|Lona"] },
    "Fendi": { categoria: "Bolsa", materiais: "Couro e canvas",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Baguette", "Peekaboo", "First", "Sunshine", "FF Logo|Moletom|Algodão"] },
    "Versace": { categoria: "Camisa", materiais: "Seda",
        pontos: ["logotipo", "etiqueta interna", "etiqueta de composição", "costura", "material", "estampa"],
        modelos: ["Barocco|Camisa|Seda", "Medusa|Camiseta|Algodão", "Chain Reaction|Tênis|Malha", "La Medusa|Bolsa|Couro"] },
    "Stone Island": { categoria: "Jaqueta", materiais: "Nylon",
        pontos: ["etiqueta interna", "logotipo", "aviamentos", "costura", "material", "numeração"],
        modelos: ["Ghost Piece", "Soft Shell-R", "Crinkle Reps", "Membrana", "Moletom com badge|Moletom|Algodão", "Overshirt|Camisa|Algodão"] },
    "Off-White": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Arrows", "Diag", "Out of Office|Tênis|Couro", "Industrial Belt|Cinto|Lona", "Moletom Arrows|Moletom|Algodão"] },
    "Supreme": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Box Logo", "Box Logo Tee|Camiseta|Algodão", "Arc Logo", "Boné Camp Cap|Boné|Algodão", "Shoulder Bag|Bolsa|Nylon"] },
    "Palm Angels": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "logotipo", "costura", "material", "acabamento"],
        modelos: ["Logo", "Bear", "Track Jacket|Jaqueta|Poliéster", "Calça Track|Calça|Poliéster"] },
    "Amiri": { categoria: "Calça", materiais: "Denim",
        pontos: ["etiqueta interna", "logotipo", "aviamentos", "costura", "material", "acabamento"],
        modelos: ["MX1|Calça|Denim", "Bones|Calça|Denim", "Skel Top|Tênis|Couro", "MA-1|Tênis|Couro", "Camiseta Logo|Camiseta|Algodão"] },
    "Essentials": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Moletom com capuz", "Calça moletom|Calça|Algodão", "Camiseta|Camiseta|Algodão", "Bermuda|Bermuda|Algodão"] },
    "Nike": { categoria: "Tênis", materiais: "Couro e malha",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Air Force 1", "Dunk Low", "SB Dunk", "Air Max 90", "Air Max 95", "Air Max 97", "Air Max Plus (TN)", "Vomero 5", "Cortez|Tênis|Couro", "Blazer Mid", "P-6000", "Tech Fleece|Moletom|Tech Fleece"] },
    "Jordan": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Air Jordan 1 High", "Air Jordan 1 Mid", "Air Jordan 1 Low", "Air Jordan 3", "Air Jordan 4", "Air Jordan 5", "Air Jordan 6", "Air Jordan 11", "Air Jordan 12"] },
    "Adidas": { categoria: "Tênis", materiais: "Couro e malha",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração"],
        modelos: ["Samba", "Gazelle", "Campus 00s|Tênis|Camurça", "Superstar|Tênis|Couro", "Stan Smith|Tênis|Couro", "Forum Low|Tênis|Couro", "Handball Spezial|Tênis|Camurça", "SL 72", "Ultraboost|Tênis|Primeknit", "Adilette|Chinelo|Borracha"] },
    "New Balance": { categoria: "Tênis", materiais: "Camurça e malha",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração"],
        modelos: ["550|Tênis|Couro", "9060", "2002R", "530", "990", "1906R", "327", "574"] },
    "Arc'teryx": { categoria: "Jaqueta", materiais: "Gore-Tex",
        pontos: ["etiqueta interna", "logotipo", "aviamentos", "costura", "material", "acabamento"],
        modelos: ["Beta LT", "Beta AR", "Alpha SV", "Atom|Jaqueta|Nylon com enchimento", "Mantis|Mochila|Nylon"] },
    "Carhartt": { categoria: "Jaqueta", materiais: "Lona de algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Detroit Jacket", "Active Jacket", "Gorro Watch|Gorro|Acrílico", "Calça Double Knee|Calça|Lona de algodão", "Chase|Moletom|Algodão"] },
    "Yeezy": { categoria: "Tênis", materiais: "Primeknit",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Boost 350 V2", "Boost 700", "500", "Foam Runner|Sandália|EVA", "Slide|Chinelo|EVA"] },
    "Vans": { categoria: "Tênis", materiais: "Lona e camurça",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Old Skool", "Sk8-Hi", "Authentic", "Knu Skool", "Slip-On", "Era"] },
    "Converse": { categoria: "Tênis", materiais: "Lona",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Chuck 70", "Chuck Taylor All Star", "Run Star Hike", "One Star"] },
    "Asics": { categoria: "Tênis", materiais: "Malha e couro sintético",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Gel-Kayano 14", "Gel-1130", "Gel-NYC", "GT-2160", "Gel-Lyte III", "Gel-Nimbus"] },
    "Onitsuka Tiger": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Mexico 66", "Mexico 66 SD", "Tokuten"] },
    "Puma": { categoria: "Tênis", materiais: "Camurça",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Suede", "Speedcat", "Palermo", "RS-X", "Mostro"] },
    "Reebok": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Club C 85", "Classic Leather", "Instapump Fury"] },
    "Salomon": { categoria: "Tênis", materiais: "Malha e TPU",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["XT-6", "XT-4", "ACS Pro", "Speedcross", "XA Pro 3D"] },
    "On": { categoria: "Tênis", materiais: "Malha",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Cloud 5", "Cloudmonster", "Cloudtilt", "Cloudswift"] },
    "Hoka": { categoria: "Tênis", materiais: "Malha",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Clifton", "Bondi", "Mafate Speed", "Speedgoat"] },
    "Mizuno": { categoria: "Tênis", materiais: "Malha",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Wave Prophecy", "Wave Rider", "Wave Creation", "Wave Mujin"] },
    "Veja": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["V-10", "Campo", "Esplar", "V-12"] },
    "Common Projects": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Achilles Low", "Achilles High", "BBall"] },
    "Alexander McQueen": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Oversized Sneaker", "Tread Slick", "Skull|Lenço|Seda"] },
    "Christian Louboutin": { categoria: "Sapato", materiais: "Couro",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["Louis Junior Spikes|Tênis|Couro", "So Kate", "Pigalle", "Seavaste|Tênis|Couro"] },
    "Birkenstock": { categoria: "Sandália", materiais: "Couro e cortiça",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["Arizona", "Boston|Babuche|Camurça", "Madrid", "Gizeh", "Eva|Sandália|EVA"] },
    "Crocs": { categoria: "Babuche", materiais: "Croslite",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["Classic Clog", "Echo Clog", "Mega Crush"] },
    "Timberland": { categoria: "Bota", materiais: "Nobuck",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["6-Inch Premium", "Euro Hiker", "3-Eye Classic|Sapato|Couro"] },
    "Dr. Martens": { categoria: "Bota", materiais: "Couro",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["1460", "1461|Sapato|Couro", "Jadon", "2976 Chelsea", "Adrian|Sapato|Couro"] },
    "UGG": { categoria: "Bota", materiais: "Pele de carneiro",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["Classic Mini", "Ultra Mini", "Tasman|Babuche|Camurça", "Tazz|Babuche|Camurça"] },
    "Ferragamo": { categoria: "Sapato", materiais: "Couro",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["Vara", "Gancini", "Parigina"] },
    "Givenchy": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Antigona", "4G", "Voyou", "Moletom 4G|Moletom|Algodão"] },
    "Valentino": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Rockstud", "Roman Stud", "VLogo", "One Stud"] },
    "Balmain": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "B-Bold|Tênis|Couro", "B-Buzz|Bolsa|Couro", "Jaqueta de botões|Jaqueta|Lã"] },
    "Loewe": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Puzzle", "Hammock", "Flamenco", "Basket|Bolsa|Folha de palmeira", "Anagram|Camiseta|Algodão"] },
    "Celine": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Triomphe", "Luggage", "Belt Bag", "Ava", "16"] },
    "Miu Miu": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Wander", "Arcadie", "Aventure", "Beau"] },
    "Goyard": { categoria: "Bolsa", materiais: "Canvas Goyardine",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Saint Louis", "Artois", "Anjou", "Saigon", "Saint Sulpice|Carteira|Canvas Goyardine"] },
    "Dolce & Gabbana": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["DG Logo", "Sicily|Bolsa|Couro", "Portofino|Tênis|Couro"] },
    "Giorgio Armani": { categoria: "Camisa", materiais: "Algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Emporio Armani", "Armani Exchange", "EA7"] },
    "Moschino": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Teddy Bear", "Logo", "Couture"] },
    "Kenzo": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Tiger", "Boke Flower", "Kenzo Paris"] },
    "Maison Margiela": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Tabi|Bota|Couro", "Replica", "GAT", "5AC|Bolsa|Couro", "Glam Slam|Bolsa|Couro"] },
    "Rick Owens": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Geobasket", "Ramones", "DRKSHDW", "Jumbo Lace"] },
    "Thom Browne": { categoria: "Camisa", materiais: "Algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["4-Bar", "Oxford", "Cardigan 4-Bar|Cardigã|Lã"] },
    "Jacquemus": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Le Chiquito", "Le Bambino", "Le Grand Bambino", "Camiseta Logo|Camiseta|Algodão"] },
    "Ami Paris": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Ami de Coeur", "Camiseta Ami de Coeur|Camiseta|Algodão", "Cardigã|Cardigã|Lã"] },
    "Acne Studios": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Face", "Logo", "Cachecol|Cachecol|Lã"] },
    "Lanvin": { categoria: "Tênis", materiais: "Couro",
        pontos: ["solado", "entressola", "etiqueta interna", "logotipo", "costura", "numeração", "acabamento"],
        modelos: ["Curb", "Clay"] },
    "Coach": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Tabby", "Pillow Tabby", "Rogue", "Willow"] },
    "Michael Kors": { categoria: "Bolsa", materiais: "Couro saffiano",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Jet Set", "Hamilton", "Mercer", "Voyager"] },
    "Tory Burch": { categoria: "Bolsa", materiais: "Couro",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "numeração"],
        modelos: ["Fleming", "Kira", "Ella", "Miller|Sandália|Couro"] },
    "Karl Lagerfeld": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Ikonik", "Colab x Puma|Camisa|Algodão", "K/Signature|Bolsa|Couro"] },
    "Hugo Boss": { categoria: "Camisa", materiais: "Algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["BOSS", "HUGO", "Polo|Polo|Piquet"] },
    "Fear of God": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Eternal", "Main Line", "Athletics|Tênis|Couro"] },
    "Stüssy": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["World Tour", "8 Ball", "Basic Logo", "Moletom Logo|Moletom|Algodão"] },
    "Bape": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Shark Hoodie", "Ape Head", "1st Camo", "Bapesta|Tênis|Couro"] },
    "Palace": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Tri-Ferg", "Moletom Tri-Ferg|Moletom|Algodão"] },
    "Corteiz": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Alcatraz", "Guerillaz", "Calça cargo|Calça|Algodão", "Moletom Alcatraz|Moletom|Algodão"] },
    "Trapstar": { categoria: "Jaqueta", materiais: "Nylon",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Irongate", "Shooters", "Decoded", "Conjunto moletom|Moletom|Algodão"] },
    "Gallery Dept.": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Calça Flare|Calça|Denim", "Boné Logo|Boné|Algodão"] },
    "Rhude": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Bermuda|Bermuda|Algodão"] },
    "Chrome Hearts": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Horseshoe", "Cross", "Boné Trucker|Boné|Algodão e tela", "Moletom|Moletom|Algodão"] },
    "Kith": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Box Logo", "Classic Logo"] },
    "Represent": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Owners Club", "Logo"] },
    "Hellstar": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Moletom|Moletom|Algodão"] },
    "Sp5der": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Web", "Logo"] },
    "Denim Tears": { categoria: "Calça", materiais: "Denim",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Cotton Wreath", "Moletom Cotton Wreath|Moletom|Algodão"] },
    "Broken Planet": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Calça moletom|Calça|Algodão"] },
    "Aimé Leon Dore": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Boné|Boné|Lã"] },
    "Anti Social Social Club": { categoria: "Moletom", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo"] },
    "Vlone": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Big V", "Friends"] },
    "Diesel": { categoria: "Calça", materiais: "Denim",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["1DR|Bolsa|Couro", "D-Logo", "Jeans"] },
    "Lacoste": { categoria: "Polo", materiais: "Piquet de algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["L.12.12", "Slim Fit", "Carnaby|Tênis|Couro"] },
    "Tommy Hilfiger": { categoria: "Polo", materiais: "Piquet de algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Flag", "Monogram", "Jaqueta|Jaqueta|Nylon"] },
    "Calvin Klein": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Monogram", "Jeans|Calça|Denim", "Cueca|Roupa íntima|Algodão"] },
    "The North Face": { categoria: "Jaqueta", materiais: "Nylon e penas",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Nuptse 1996", "Denali|Jaqueta|Fleece", "McMurdo", "Himalayan"] },
    "Canada Goose": { categoria: "Jaqueta", materiais: "Arctic Tech e penas",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Expedition", "Chilliwack", "Langford", "Crofton"] },
    "C.P. Company": { categoria: "Jaqueta", materiais: "Nylon",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Goggle", "Lens", "Moletom Lens|Moletom|Algodão"] },
    "Patagonia": { categoria: "Jaqueta", materiais: "Fleece",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Retro-X", "Better Sweater", "Down Sweater|Jaqueta|Nylon e penas"] },
    "Barbour": { categoria: "Jaqueta", materiais: "Algodão encerado",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Bedale", "Beaufort", "International"] },
    "Ray-Ban": { categoria: "Óculos", materiais: "Acetato",
        pontos: ["logotipo", "material", "acabamento", "numeração", "embalagem"],
        modelos: ["Wayfarer", "Aviador|Óculos|Metal", "Clubmaster", "Round|Óculos|Metal"] },
    "Oakley": { categoria: "Óculos", materiais: "O Matter",
        pontos: ["logotipo", "material", "acabamento", "numeração", "embalagem"],
        modelos: ["Juliet|Óculos|Metal", "Radar EV", "Holbrook", "Sutro"] },
    "Goorin Bros": { categoria: "Boné", materiais: "Algodão e tela",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "acabamento"],
        modelos: ["Stallion", "Animal Farm Trucker", "The Cock", "The Wolf"] },
    "New Era": { categoria: "Boné", materiais: "Lã",
        pontos: ["logotipo", "aviamentos", "etiqueta interna", "costura", "material", "acabamento"],
        modelos: ["59FIFTY", "9FORTY", "9FIFTY"] },
    "Osklen": { categoria: "Sapatênis", materiais: "Couro",
        pontos: ["solado", "logotipo", "material", "costura", "numeração", "acabamento"],
        modelos: ["Bossanova", "Riva", "Camiseta|Camiseta|Algodão"] },
    "Reserva": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Pica-Pau", "Polo|Polo|Piquet de algodão"] },
    "Approve": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Moletom|Moletom|Algodão"] },
    "Pace": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Moletom|Moletom|Algodão"] },
    "Baw Clothing": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Moletom|Moletom|Algodão"] },
    "High Company": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Moletom|Moletom|Algodão"] },
    "Sufgang": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Calça|Calça|Algodão"] },
    "Piet": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Moletom|Moletom|Algodão"] },
    "Class": { categoria: "Camiseta", materiais: "Algodão",
        pontos: ["estampa", "etiqueta interna", "etiqueta de composição", "logotipo", "costura", "material"],
        modelos: ["Logo", "Moletom|Moletom|Algodão"] },
    "Aramis": { categoria: "Camisa", materiais: "Algodão",
        pontos: ["etiqueta interna", "etiqueta de composição", "logotipo", "aviamentos", "costura", "material"],
        modelos: ["Social", "Polo|Polo|Piquet de algodão"] },
};
async function comprimirImagem(file, max = 1600, q = 0.82) {
    const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = () => rej(new Error("Não foi possível ler o arquivo."));
        r.readAsDataURL(file);
    });
    const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error("Formato de imagem não suportado."));
        i.src = dataUrl;
    });
    const escala = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.width * escala);
    cv.height = Math.round(img.height * escala);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", q);
}
const carregarImg = (src, cache) => new Promise((res) => {
    if (cache.has(src))
        return res(cache.get(src));
    const i = new Image();
    i.onload = () => { cache.set(src, i); res(i); };
    i.onerror = () => res(null);
    i.src = src;
});
/* ==========================================================================
   PDF — o certificado embalado como documento de uma página
   ========================================================================== */
const bytesDeTexto = (s) => {
    const a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++)
        a[i] = s.charCodeAt(i) & 0xff;
    return a;
};
const base64ParaBytes = (b64) => {
    const bin = atob(b64);
    const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++)
        a[i] = bin.charCodeAt(i);
    return a;
};
const juntarBytes = (lista) => {
    const total = lista.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total);
    let k = 0;
    for (const p of lista) {
        out.set(p, k);
        k += p.length;
    }
    return out;
};
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const escaparPdf = (s) => semAcento(s).replace(/([\\()])/g, "\\$1");
/* Lê largura, altura e número de cores direto do cabeçalho do JPEG */
function dimensoesJpeg(b) {
    let i = 2;
    while (i + 9 < b.length) {
        if (b[i] !== 0xff) {
            i++;
            continue;
        }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
            return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], cores: b[i + 9] };
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
            i += 2;
            continue;
        }
        i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
    return null;
}
function montarPdf(jpegDataUrl, larguraPx, alturaPx, meta = {}) {
    const jpeg = base64ParaBytes(jpegDataUrl.split(",")[1]);
    /* O PDF precisa declarar o tamanho REAL da imagem; senão alguns leitores embaralham */
    const dim = dimensoesJpeg(jpeg);
    if (dim) {
        larguraPx = dim.w;
        alturaPx = dim.h;
    }
    const espacoCor = dim && dim.cores === 1 ? "/DeviceGray" : "/DeviceRGB";
    const PW = 595.28;
    const PH = Number(((PW * alturaPx) / larguraPx).toFixed(2));
    const partes = [];
    const offsets = [];
    let pos = 0;
    const push = (p) => {
        const b = typeof p === "string" ? bytesDeTexto(p) : p;
        partes.push(b);
        pos += b.length;
    };
    const obj = (n, corpo, fluxo) => {
        offsets[n] = pos;
        push(`${n} 0 obj\n${corpo}\n`);
        if (fluxo) {
            push("stream\n");
            push(fluxo);
            push("\nendstream\n");
        }
        push("endobj\n");
    };
    const conteudo = `q\n${PW} 0 0 ${PH} 0 0 cm\n/Im0 Do\nQ\n`;
    push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] ` +
        `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    obj(4, `<< /Type /XObject /Subtype /Image /Width ${larguraPx} /Height ${alturaPx} ` +
        `/ColorSpace ${espacoCor} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
    obj(5, `<< /Length ${conteudo.length} >>`, conteudo);
    obj(6, `<< /Title (${escaparPdf(meta.titulo)}) /Author (Legitt) ` +
        `/Subject (${escaparPdf(meta.assunto)}) /Creator (Legitt) /Producer (Legitt) >>`);
    const xrefPos = pos;
    let xref = "xref\n0 7\n0000000000 65535 f \n";
    for (let n = 1; n <= 6; n++)
        xref += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
    push(xref);
    push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);
    return juntarBytes(partes);
}
/* ZIP sem compressão — para baixar uma leva inteira de certificados */
const CRC_TAB = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();
const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++)
        c = CRC_TAB[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};
const u16 = (n) => new Uint8Array([n & 255, (n >>> 8) & 255]);
const u32 = (n) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
function montarZip(arquivos) {
    const d = new Date();
    const dosData = (((d.getFullYear() - 1980) & 127) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const dosHora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const corpo = [];
    const central = [];
    let offset = 0;
    for (const a of arquivos) {
        const nome = bytesDeTexto(a.nome);
        const crc = crc32(a.dados);
        const local = juntarBytes([
            u32(0x04034b50), u16(20), u16(0), u16(0), u16(dosHora), u16(dosData),
            u32(crc), u32(a.dados.length), u32(a.dados.length),
            u16(nome.length), u16(0), nome,
        ]);
        corpo.push(local, a.dados);
        central.push(juntarBytes([
            u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(dosHora), u16(dosData),
            u32(crc), u32(a.dados.length), u32(a.dados.length),
            u16(nome.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nome,
        ]));
        offset += local.length + a.dados.length;
    }
    const dir = juntarBytes(central);
    const fim = juntarBytes([
        u32(0x06054b50), u16(0), u16(0),
        u16(arquivos.length), u16(arquivos.length),
        u32(dir.length), u32(offset), u16(0),
    ]);
    return new Blob([juntarBytes(corpo), dir, fim], { type: "application/zip" });
}
function baixar(dados, nome, tipo) {
    const blob = dados instanceof Blob ? dados : new Blob([dados], { type: tipo });
    const u = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = u;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
}
/* Armazenamento persistente */
const IDX = "legitt:indice";
/* rascunho do certificado em preenchimento e últimos responsáveis usados */
const RASCUNHO = "legitt:rascunho";
const PREF = "legitt:pref";

const fonte = (tam, familia = GEO, peso = 400) => `${peso} ${tam}px ${familia}`;
/* Rótulo que nunca invade a coluna vizinha: reduz corpo e espaçamento até caber */
function rotuloAjustado(ctx, txt, x, y, larguraMax, tracking = 4, corpo = 19) {
    const medir = (tam, tr) => {
        ctx.font = fonte(tam);
        const chars = [...txt];
        return chars.reduce((s, ch) => s + ctx.measureText(ch).width + tr, 0) - tr;
    };
    let tam = corpo;
    let tr = tracking;
    while (medir(tam, tr) > larguraMax && (tam > 13 || tr > 0.8)) {
        if (tr > 0.8)
            tr = Math.max(0.8, tr - 0.4);
        else
            tam -= 0.5;
    }
    ctx.font = fonte(tam);
    return textoEspacado(ctx, txt, x, y, tr);
}
function textoEspacado(ctx, txt, x, y, tracking, align = "left") {
    const chars = [...txt];
    const larg = chars.reduce((s, ch) => s + ctx.measureText(ch).width + tracking, 0) - tracking;
    let cx = align === "right" ? x - larg : align === "center" ? x - larg / 2 : x;
    for (const ch of chars) {
        ctx.fillText(ch, cx, y);
        cx += ctx.measureText(ch).width + tracking;
    }
    return larg;
}
function quebrar(ctx, txt, maxW, maxLinhas) {
    const palavras = String(txt).split(/\s+/).filter(Boolean);
    const linhas = [];
    let atual = "";
    for (const p of palavras) {
        const teste = atual ? atual + " " + p : p;
        if (ctx.measureText(teste).width <= maxW)
            atual = teste;
        else {
            if (atual)
                linhas.push(atual);
            atual = p;
            if (linhas.length === maxLinhas)
                break;
        }
    }
    if (atual && linhas.length < maxLinhas)
        linhas.push(atual);
    if (linhas.length && ctx.measureText(linhas[linhas.length - 1]).width > maxW) {
        let s = linhas[linhas.length - 1];
        while (s.length > 1 && ctx.measureText(s + "…").width > maxW)
            s = s.slice(0, -1);
        linhas[linhas.length - 1] = s + "…";
    }
    return linhas.length ? linhas : [""];
}
function cobrir(ctx, img, x, y, w, h) {
    const r = Math.max(w / img.width, h / img.height);
    const dw = img.width * r, dh = img.height * r;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
}
/* ==========================================================================
   Assinatura criptográfica — o certificado se prova sozinho
   ==========================================================================
   Cada certificado recebe um código derivado do seu número por HMAC-SHA256
   usando uma chave secreta que só a Legitt possui. Conferir é recalcular.
   Forjar exigiria a chave. Não depende de servidor, site ou banco de dados.
   ========================================================================== */
const hexParaBytes = (h) => new Uint8Array((String(h).match(/../g) || []).map((x) => parseInt(x, 16)));
const bytesParaHex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const gerarChave = () => {
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    return bytesParaHex(b);
};
async function assinar(chaveHex, mensagem) {
    const k = await crypto.subtle.importKey("raw", hexParaBytes(chaveHex), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(mensagem));
    return new Uint8Array(s);
}
/* Código legível: 12 caracteres em três blocos, alfabeto sem letra ambígua */
const codigoDaAssinatura = (sig) => {
    if (!sig || sig.length < 12)
        return "";
    let s = "";
    for (let i = 0; i < 12; i++)
        s += B32[sig[i] % 32];
    return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
};
/* Nome normalizado: a conferência não pode quebrar por acento ou caixa */
const normalizarNome = (t) => String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
/* O código de validação nasce do número do certificado. */
const msgCodigo = (id) => `LEGITT-COD|${id}`;
/* A partir da versão 2 do certificado, a Cifra nasce de uma assinatura
   separada: o desenho continua único, mas não revela nada do código.
   Certificados da versão 1 continuam desenhados exatamente como foram emitidos. */
const msgCifra = (id) => `LEGITT-CIFRA|${id}`;
const VERSAO_CERT = 2;
/* ==========================================================================
   QR Code — codificador próprio, modo byte, correção de erro nível M.
   Escrito à mão porque o aplicativo roda offline: nada de CDN em runtime.
   Cobre as versões 1 a 10, o que dá folga de sobra para uma URL.
   ========================================================================== */
/* --- corpo finito GF(256), polinômio primitivo 0x11D --- */
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function () {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100)
            x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++)
        GF_EXP[i] = GF_EXP[i - 255];
})();
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);
/* gerador de Reed-Solomon de grau n */
function rsGerador(n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
        const novo = new Array(g.length + 1).fill(0);
        for (let j = 0; j < g.length; j++) {
            novo[j] ^= g[j];
            novo[j + 1] ^= gfMul(g[j], GF_EXP[i]);
        }
        g = novo;
    }
    return g;
}
/* resto da divisão: são os códigos de correção */
function rsResto(dados, n) {
    const g = rsGerador(n);
    const r = new Array(n).fill(0);
    for (const d of dados) {
        const fator = d ^ r[0];
        r.shift();
        r.push(0);
        if (fator !== 0)
            for (let i = 0; i < n; i++)
                r[i] ^= gfMul(g[i + 1], fator);
    }
    return r;
}
/* --- tabelas por versão, sempre nível M ---
   [códigos de dados, CC por bloco, blocos g1, dados g1, blocos g2, dados g2] */
const TAB_M = {
    1: [16, 10, 1, 16, 0, 0],
    2: [28, 16, 1, 28, 0, 0],
    3: [44, 26, 1, 44, 0, 0],
    4: [64, 18, 2, 32, 0, 0],
    5: [86, 24, 2, 43, 0, 0],
    6: [108, 16, 4, 27, 0, 0],
    7: [124, 18, 4, 31, 0, 0],
    8: [154, 22, 2, 38, 2, 39],
    9: [182, 22, 3, 36, 2, 37],
    10: [216, 26, 4, 43, 1, 44],
};
/* posições dos padrões de alinhamento */
const ALINHA = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
};
/* bits do contador de caracteres no modo byte */
const bitsContador = (v) => (v <= 9 ? 8 : 16);
/* quantos bytes cabem em cada versão */
function capacidade(v) {
    const [dados] = TAB_M[v];
    return Math.floor((dados * 8 - 4 - bitsContador(v)) / 8);
}
function versaoPara(nBytes) {
    for (let v = 1; v <= 10; v++)
        if (nBytes <= capacidade(v))
            return v;
    return null;
}
/* --- monta o fluxo de códigos, já com correção e intercalação --- */
function codigosFinais(bytes, v) {
    const [totalDados, ccPorBloco, b1, d1, b2, d2] = TAB_M[v];
    /* fluxo de bits: modo 0100, contador, dados, terminador, preenchimento */
    const bits = [];
    const push = (valor, n) => {
        for (let i = n - 1; i >= 0; i--)
            bits.push((valor >> i) & 1);
    };
    push(0b0100, 4);
    push(bytes.length, bitsContador(v));
    for (const b of bytes)
        push(b, 8);
    const capBits = totalDados * 8;
    for (let i = 0; i < 4 && bits.length < capBits; i++)
        bits.push(0);
    while (bits.length % 8 !== 0)
        bits.push(0);
    const dados = [];
    for (let i = 0; i < bits.length; i += 8) {
        let b = 0;
        for (let j = 0; j < 8; j++)
            b = (b << 1) | bits[i + j];
        dados.push(b);
    }
    const ENCHE = [0xec, 0x11];
    let k = 0;
    while (dados.length < totalDados)
        dados.push(ENCHE[k++ % 2]);
    /* divide em blocos e calcula a correção de cada um */
    const blocos = [];
    let p = 0;
    for (let i = 0; i < b1; i++) {
        blocos.push(dados.slice(p, p + d1));
        p += d1;
    }
    for (let i = 0; i < b2; i++) {
        blocos.push(dados.slice(p, p + d2));
        p += d2;
    }
    const correcoes = blocos.map((bl) => rsResto(bl, ccPorBloco));
    /* intercala: primeiro os dados, depois a correção */
    const saida = [];
    const maxD = Math.max(d1, d2 || 0);
    for (let i = 0; i < maxD; i++)
        for (const bl of blocos)
            if (i < bl.length)
                saida.push(bl[i]);
    for (let i = 0; i < ccPorBloco; i++)
        for (const cc of correcoes)
            saida.push(cc[i]);
    return saida;
}
/* --- informação de formato: BCH(15,5) --- */
function bitsFormato(mascara) {
    const dados = (0b00 << 3) | mascara; /* 00 = nível M */
    let v = dados << 10;
    for (let i = 4; i >= 0; i--)
        if ((v >> (i + 10)) & 1)
            v ^= 0b10100110111 << i;
    return ((dados << 10) | v) ^ 0b101010000010010;
}
/* --- informação de versão: BCH(18,6), só da versão 7 em diante --- */
function bitsVersao(v) {
    let r = v << 12;
    for (let i = 5; i >= 0; i--)
        if ((r >> (i + 12)) & 1)
            r ^= 0b1111100100101 << i;
    return (v << 12) | (r & 0xfff);
}
/* --- matriz --- */
function matrizBase(v) {
    const n = v * 4 + 17;
    const m = Array.from({ length: n }, () => new Array(n).fill(null));
    const res = Array.from({ length: n }, () => new Array(n).fill(false));
    const marcar = (x, y, w, h) => {
        for (let j = 0; j < h; j++)
            for (let i = 0; i < w; i++) {
                const px = x + i, py = y + j;
                if (px >= 0 && px < n && py >= 0 && py < n)
                    res[py][px] = true;
            }
    };
    /* localizadores nos três cantos, com separador */
    const localizador = (cx, cy) => {
        for (let j = -1; j <= 7; j++)
            for (let i = -1; i <= 7; i++) {
                const px = cx + i, py = cy + j;
                if (px < 0 || px >= n || py < 0 || py >= n)
                    continue;
                const borda = i >= 0 && i <= 6 && (j === 0 || j === 6);
                const lado = j >= 0 && j <= 6 && (i === 0 || i === 6);
                const meio = i >= 2 && i <= 4 && j >= 2 && j <= 4;
                m[py][px] = borda || lado || meio;
                res[py][px] = true;
            }
    };
    localizador(0, 0);
    localizador(n - 7, 0);
    localizador(0, n - 7);
    /* linhas de sincronismo */
    for (let i = 8; i < n - 8; i++) {
        m[6][i] = i % 2 === 0;
        res[6][i] = true;
        m[i][6] = i % 2 === 0;
        res[i][6] = true;
    }
    /* padrões de alinhamento, exceto onde colidem com os localizadores */
    const pos = ALINHA[v];
    for (const cy of pos)
        for (const cx of pos) {
            const cantoLoc = (cx <= 8 && cy <= 8) || (cx >= n - 9 && cy <= 8) || (cx <= 8 && cy >= n - 9);
            if (cantoLoc)
                continue;
            for (let j = -2; j <= 2; j++)
                for (let i = -2; i <= 2; i++) {
                    m[cy + j][cx + i] =
                        Math.max(Math.abs(i), Math.abs(j)) !== 1;
                    res[cy + j][cx + i] = true;
                }
        }
    /* módulo sempre escuro */
    m[n - 8][8] = true;
    res[n - 8][8] = true;
    /* áreas reservadas para formato e versão */
    marcar(0, 8, 9, 1);
    marcar(8, 0, 1, 9);
    marcar(n - 8, 8, 8, 1);
    marcar(8, n - 8, 1, 8);
    if (v >= 7) {
        marcar(n - 11, 0, 3, 6);
        marcar(0, n - 11, 6, 3);
    }
    return { n, m, res };
}
function preencherFormato(m, n, mascara) {
    const f = bitsFormato(mascara);
    const bit = (i) => ((f >> i) & 1) === 1;
    /* m[linha][coluna]. No aplicativo antigo linha e coluna estavam trocadas aqui,
       e boa parte dos leitores não conseguia ler o QR. */
    for (let i = 0; i <= 5; i++)
        m[i][8] = bit(i);
    m[7][8] = bit(6);
    m[8][8] = bit(7);
    m[8][7] = bit(8);
    for (let i = 9; i <= 14; i++)
        m[8][14 - i] = bit(i);
    for (let i = 0; i <= 7; i++)
        m[8][n - 1 - i] = bit(i);
    for (let i = 8; i <= 14; i++)
        m[n - 15 + i][8] = bit(i);
}
function preencherVersao(m, n, v) {
    if (v < 7)
        return;
    const b = bitsVersao(v);
    for (let i = 0; i < 18; i++) {
        const on = ((b >> i) & 1) === 1;
        const lin = Math.floor(i / 3);
        const col = i % 3;
        m[lin][n - 11 + col] = on;
        m[n - 11 + col][lin] = on;
    }
}
const MASCARAS = [
    (l, c) => (l + c) % 2 === 0,
    (l) => l % 2 === 0,
    (l, c) => c % 3 === 0,
    (l, c) => (l + c) % 3 === 0,
    (l, c) => (Math.floor(l / 2) + Math.floor(c / 3)) % 2 === 0,
    (l, c) => ((l * c) % 2) + ((l * c) % 3) === 0,
    (l, c) => (((l * c) % 2) + ((l * c) % 3)) % 2 === 0,
    (l, c) => (((l + c) % 2) + ((l * c) % 3)) % 2 === 0,
];
function colocarDados(m, res, n, codigos) {
    const bits = [];
    for (const cw of codigos)
        for (let i = 7; i >= 0; i--)
            bits.push((cw >> i) & 1);
    let k = 0;
    let subindo = true;
    for (let colDir = n - 1; colDir > 0; colDir -= 2) {
        if (colDir === 6)
            colDir = 5; /* a coluna 6 é de sincronismo */
        for (let passo = 0; passo < n; passo++) {
            const lin = subindo ? n - 1 - passo : passo;
            for (const col of [colDir, colDir - 1]) {
                if (res[lin][col])
                    continue;
                m[lin][col] = k < bits.length ? bits[k] === 1 : false;
                k++;
            }
        }
        subindo = !subindo;
    }
}
/* --- penalidades, para escolher a máscara --- */
function penalidade(m, n) {
    let p = 0;
    /* sequências de 5 ou mais iguais */
    for (let i = 0; i < n; i++) {
        for (const linha of [true, false]) {
            let cont = 1;
            for (let j = 1; j < n; j++) {
                const a = linha ? m[i][j] : m[j][i];
                const b = linha ? m[i][j - 1] : m[j - 1][i];
                if (a === b)
                    cont++;
                else {
                    if (cont >= 5)
                        p += 3 + (cont - 5);
                    cont = 1;
                }
            }
            if (cont >= 5)
                p += 3 + (cont - 5);
        }
    }
    /* blocos 2x2 da mesma cor */
    for (let i = 0; i < n - 1; i++)
        for (let j = 0; j < n - 1; j++) {
            const a = m[i][j];
            if (a === m[i][j + 1] && a === m[i + 1][j] && a === m[i + 1][j + 1])
                p += 3;
        }
    /* padrão parecido com localizador */
    const alvo1 = [true, false, true, true, true, false, true, false, false, false, false];
    const alvo2 = [false, false, false, false, true, false, true, true, true, false, true];
    const casa = (get, i, j, alvo) => {
        for (let k = 0; k < 11; k++)
            if (get(i, j + k) !== alvo[k])
                return false;
        return true;
    };
    for (let i = 0; i < n; i++)
        for (let j = 0; j <= n - 11; j++) {
            const hor = (a, b) => m[a][b];
            const ver = (a, b) => m[b][a];
            if (casa(hor, i, j, alvo1) || casa(hor, i, j, alvo2))
                p += 40;
            if (casa(ver, i, j, alvo1) || casa(ver, i, j, alvo2))
                p += 40;
        }
    /* desequilíbrio entre claros e escuros */
    let escuros = 0;
    for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++)
            if (m[i][j])
                escuros++;
    const pct = (escuros * 100) / (n * n);
    p += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return p;
}
/* --- API --- */
function qrMatriz(texto) {
    const bytes = Array.from(new TextEncoder().encode(String(texto)));
    const v = versaoPara(bytes.length);
    if (!v)
        return null; /* texto longo demais: o chamador decide o que fazer */
    const codigos = codigosFinais(bytes, v);
    let melhor = null;
    for (let mask = 0; mask < 8; mask++) {
        const { n, m, res } = matrizBase(v);
        colocarDados(m, res, n, codigos);
        for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++)
                if (!res[i][j] && MASCARAS[mask](i, j))
                    m[i][j] = !m[i][j];
        preencherFormato(m, n, mask);
        preencherVersao(m, n, v);
        const p = penalidade(m, n);
        if (!melhor || p < melhor.p)
            melhor = { p, n, m, v, mask };
    }
    return melhor;
}
/* O QR aguenta até a versão 10; acima disso o app avisa em vez de imprimir torto. */
const qrCabe = (texto) => versaoPara(new TextEncoder().encode(String(texto)).length) !== null;
/* Desenha o QR num quadrado de lado x lado, com margem de silêncio própria. */
function qrNoCanvas(ctx, texto, x, y, lado, cor) {
    const r = qrMatriz(texto);
    if (!r)
        return false;
    const esc = 4; /* zona de silêncio exigida pelo padrão */
    const total = r.n + esc * 2;
    const passo = lado / total;
    ctx.save();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x, y, lado, lado);
    ctx.fillStyle = cor;
    for (let i = 0; i < r.n; i++)
        for (let j = 0; j < r.n; j++)
            if (r.m[i][j])
                ctx.fillRect(x + (j + esc) * passo, y + (i + esc) * passo, Math.ceil(passo), Math.ceil(passo));
    ctx.restore();
    return true;
}
/* --------------------------------------------------------------------------
   A CIFRA LEGITT — o desenho é a própria assinatura
   --------------------------------------------------------------------------
   Quatro anéis de setores acesos ou apagados pelos bits da assinatura,
   espelhados no eixo vertical para que o resultado pareça desenhado e não
   sorteado. Dois certificados nunca produzem a mesma cifra.
   -------------------------------------------------------------------------- */
function cifraNoCanvas(ctx, sig, cx, cy, raio, cor) {
    if (!sig || !sig.length)
        return;
    const bits = [];
    for (const b of sig)
        for (let i = 7; i >= 0; i--)
            bits.push((b >> i) & 1);
    ctx.save();
    const ANEIS = 4;
    const SETORES = 24;
    const meia = SETORES / 2;
    for (let a = 0; a < ANEIS; a++) {
        const rInt = raio * (0.30 + a * 0.155);
        const rExt = rInt + raio * 0.115;
        for (let s = 0; s < SETORES; s++) {
            const espelho = s < meia ? s : SETORES - 1 - s;
            if (!bits[(a * meia + espelho) % bits.length])
                continue;
            const folga = 0.016;
            const a0 = (s / SETORES) * Math.PI * 2 - Math.PI / 2 + folga;
            const a1 = ((s + 1) / SETORES) * Math.PI * 2 - Math.PI / 2 - folga;
            ctx.beginPath();
            ctx.arc(cx, cy, rExt, a0, a1);
            ctx.arc(cx, cy, rInt, a1, a0, true);
            ctx.closePath();
            ctx.fillStyle = cor;
            ctx.fill();
        }
    }
    ctx.strokeStyle = cor;
    ctx.lineWidth = Math.max(1, raio * 0.03);
    ctx.beginPath();
    ctx.arc(cx, cy, raio * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, raio * 0.185, 0, Math.PI * 2);
    ctx.fillStyle = cor;
    ctx.fill();
    ctx.restore();
}
/* Glifo do Instagram, desenhado à mão para não depender de fonte ou imagem */
function glifoInstagram(ctx, x, y, lado, cor) {
    const r = lado * 0.28;
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    ctx.lineWidth = Math.max(1.4, lado * 0.085);
    ctx.beginPath();
    if (ctx.roundRect) {
        ctx.roundRect(x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, lado - ctx.lineWidth, lado - ctx.lineWidth, r);
    }
    else {
        const a = x + ctx.lineWidth / 2, b = y + ctx.lineWidth / 2, l = lado - ctx.lineWidth;
        ctx.moveTo(a + r, b);
        ctx.arcTo(a + l, b, a + l, b + l, r);
        ctx.arcTo(a + l, b + l, a, b + l, r);
        ctx.arcTo(a, b + l, a, b, r);
        ctx.arcTo(a, b, a + l, b, r);
        ctx.closePath();
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + lado / 2, y + lado / 2, lado * 0.235, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + lado * 0.755, y + lado * 0.248, Math.max(1.1, lado * 0.062), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}
function selo(ctx, cx, cy, raio, cor) {
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.arc(cx, cy, raio, 0, Math.PI * 2);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, raio - 6, 0, Math.PI * 2);
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.arc(cx, cy, raio * 0.63, 0, Math.PI * 2);
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    const texto = "· legitt · autenticação · verificado";
    const rt = raio * 0.81;
    const tracking = raio * 0.028;
    ctx.font = fonte(raio * 0.15);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const chars = [...texto];
    const total = chars.reduce((s, ch) => s + (ctx.measureText(ch).width + tracking) / rt, 0);
    let ang = -Math.PI / 2 - total / 2;
    ctx.save();
    ctx.translate(cx, cy);
    for (const ch of chars) {
        const w = ctx.measureText(ch).width;
        ang += w / 2 / rt;
        ctx.save();
        ctx.rotate(ang);
        ctx.translate(0, -rt);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        ang += (w / 2 + tracking) / rt;
    }
    ctx.restore();
    ctx.restore();
    const alt = raio * 0.3;
    marcaNoCanvas(ctx, cx - marcaLargura(alt) / 2, cy - alt / 2, alt, cor);
}
/** Desenha o certificado inteiro no contexto informado. */
function desenharCertificado(ctx, c, imgs, W, H) {
    const v = VEREDITOS[c.veredito] || VEREDITOS.autentico;
    const P = 56;
    const contW = W - P * 2;
    const fotos = (c.fotos || []).filter((_, i) => imgs[i]);
    const n = fotos.length;
    /* Parecer negativo não carrega código de validação: não há autenticidade a conferir */
    const negativo = c.veredito === "inautentico";
    const dados = [
        ["Materiais", c.materiais],
        ["Conservação", c.condicao],
        ["Titular", c.titular],
        ["Validação", negativo ? "" : codigoDaAssinatura(c.sig ? hexParaBytes(c.sig) : null)],
        ["Transferido de", c.anterior],
    ].filter(([, val]) => val && String(val).trim());
    const parecer = [
        (c.metodo || "").trim() ? (c.metodo || "").trim().replace(/\.?$/, ".") : "",
        c.pontos && c.pontos.length
            ? `${negativo ? "Irregularidades" : "Verificados"}: ${c.pontos.join(", ")}.`
            : "",
        (c.observacoes || "").trim(),
    ].filter(Boolean).join(" ");
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    /* --- medições --- */
    /* No máximo três colunas por fileira: abaixo disso o valor fica ilegível */
    ctx.font = fonte(28);
    const POR_FILEIRA = 3;
    const fileiras = [];
    for (let i = 0; i < dados.length; i += POR_FILEIRA)
        fileiras.push(dados.slice(i, i + POR_FILEIRA));
    const nCols = Math.min(dados.length || 1, POR_FILEIRA);
    const colW = (contW - (nCols - 1) * 26) / nCols;
    const fileirasLinhas = fileiras.map((fl) => fl.map(([, val]) => quebrar(ctx, val, colW, 2)));
    const alturaFileira = fileirasLinhas.map((fl) => 46 + fl.reduce((m, l) => Math.max(m, l.length), 1) * 34);
    const faixaH = dados.length ? alturaFileira.reduce((a, b) => a + b, 0) : 0;
    ctx.font = fonte(26);
    const parecerLinhas = parecer ? quebrar(ctx, parecer, contW, 3) : [];
    const parecerH = parecerLinhas.length ? 30 + parecerLinhas.length * 36 : 0;
    /* --- pilha inferior, medida de baixo para cima --- */
    const rodapeY = H - 42;
    const faixaVerH = 108;
    const faixaVerTopo = rodapeY - 26 - faixaVerH;
    const assinaturasH = 104;
    const assinaturasBase = faixaVerTopo - 26;
    const assinaturasTopo = assinaturasBase - assinaturasH;
    const parecerTopo = assinaturasTopo - 22 - parecerH;
    const faixaTopo = parecerTopo - (parecerH ? 20 : 0) - faixaH;
    /* --- cabeçalho --- */
    let y = 54;
    const marcaAlt = 48;
    marcaNoCanvas(ctx, P, y, marcaAlt, INK);
    y += marcaAlt;
    ctx.fillStyle = INK;
    ctx.font = fonte(19);
    const yRotulo = y + 26;
    textoEspacado(ctx, "CERTIFICADO DE AUTENTICIDADE", P, yRotulo, 5.5);
    ctx.font = fonte(27, MONO);
    textoEspacado(ctx, c.id, W - P, yRotulo, 1.6, "right");
    const yRegua = yRotulo + 18;
    ctx.fillRect(P, yRegua, contW, 3);
    /* --- item --- */
    const yMarca = yRegua + 3 + 62;
    ctx.font = fonte(62);
    ctx.fillStyle = INK;
    const marcaTxt = (c.marca || "Marca não informada").trim();
    const marcaLinha = quebrar(ctx, marcaTxt, contW * 0.62, 1)[0];
    ctx.fillText(marcaLinha, P, yMarca);
    const larguraMarca = ctx.measureText(marcaLinha).width;
    const sub = [c.modelo, c.categoria].filter(Boolean).join(" · ");
    if (sub) {
        ctx.font = fonte(27);
        ctx.fillStyle = MUTED;
        ctx.textAlign = "right";
        ctx.fillText(quebrar(ctx, sub, Math.max(140, contW - larguraMarca - 24), 1)[0], W - P, yMarca);
        ctx.textAlign = "left";
    }
    /* --- fotos: elásticas, ocupam tudo que sobra --- */
    const fotosTopo = yMarca + 24;
    const fotosH = Math.max(0, faixaTopo - 22 - fotosTopo);
    if (n > 0 && fotosH > 60) {
        const cols = n === 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : n === 4 ? 2 : 3;
        const linhasG = n <= 3 ? 1 : 2;
        const gap = 12;
        const cw = (contW - (cols - 1) * gap) / cols;
        const temLegenda = fotos.some((f) => (f.legenda || "").trim());
        const legH = temLegenda ? 24 : 0;
        const ch = (fotosH - (linhasG - 1) * gap) / linhasG - legH;
        fotos.forEach((f, i) => {
            const col = i % cols, lin = Math.floor(i / cols);
            const x = P + col * (cw + gap);
            const yy = fotosTopo + lin * (ch + legH + gap);
            cobrir(ctx, imgs[i], x, yy, cw, ch);
            ctx.strokeStyle = HAIR;
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 0.5, yy + 0.5, cw - 1, ch - 1);
            if (c.marcaDagua !== false) {
                const alt = Math.min(cw * 0.13, ch * 0.24);
                ctx.save();
                ctx.shadowColor = "rgba(0,0,0,.4)";
                ctx.shadowBlur = 6;
                ctx.shadowOffsetY = 2;
                marcaNoCanvas(ctx, x + (cw - marcaLargura(alt)) / 2, yy + (ch - alt) / 2, alt, "#FFFFFF", 0.55);
                ctx.restore();
            }
            if ((f.legenda || "").trim()) {
                ctx.font = fonte(17, MONO);
                ctx.fillStyle = MUTED;
                ctx.textAlign = "left";
                ctx.fillText(quebrar(ctx, f.legenda.trim(), cw, 1)[0], x, yy + ch + 18);
            }
        });
    }
    /* --- faixa de dados --- */
    if (dados.length) {
        ctx.fillStyle = INK;
        ctx.fillRect(P, faixaTopo, contW, 2);
        ctx.fillStyle = HAIR;
        ctx.fillRect(P, faixaTopo + faixaH - 1, contW, 1);
        let yFileira = faixaTopo;
        fileiras.forEach((fileira, f) => {
            const altura = alturaFileira[f];
            if (f > 0) {
                ctx.fillStyle = HAIR;
                ctx.fillRect(P, yFileira, contW, 1);
            }
            fileira.forEach(([label], i) => {
                const x = P + i * (colW + 26);
                if (i > 0) {
                    ctx.fillStyle = HAIR;
                    ctx.fillRect(x - 14, yFileira + 14, 1, altura - 26);
                }
                ctx.fillStyle = MUTED;
                ctx.textAlign = "left";
                rotuloAjustado(ctx, label.toUpperCase(), x, yFileira + 32, colW, 4, 19);
                ctx.fillStyle = INK;
                ctx.font = fonte(28);
                fileirasLinhas[f][i].forEach((ln, k) => ctx.fillText(ln, x, yFileira + 68 + k * 34));
            });
            yFileira += altura;
        });
    }
    /* --- parecer --- */
    if (parecerLinhas.length) {
        ctx.fillStyle = MUTED;
        ctx.font = fonte(19);
        ctx.textAlign = "left";
        textoEspacado(ctx, "LAUDO DE AUTENTICAÇÃO", P, parecerTopo + 16, 4);
        ctx.fillStyle = "#333330";
        ctx.font = fonte(26);
        parecerLinhas.forEach((ln, i) => ctx.fillText(ln, P, parecerTopo + 56 + i * 36));
    }
    /* --- assinaturas, selo, cifra e QR ---
       Certificados novos não têm QR: a Cifra é a marca da Legitt.
       O QR só aparece ao redesenhar certificados antigos que o tinham. */
    const seloR = 54;
    const cifraLado = 104;
    const link = (c.link || "").trim();
    const temQr = !negativo && !!link;
    const qrLado = 104;
    const larguraDireita = seloR * 2 + 18 + cifraLado + (temQr ? 18 + qrLado : 0);
    const seloCx = W - P - larguraDireita + seloR;
    const seloCy = assinaturasBase - 52;
    selo(ctx, seloCx, seloCy, seloR, v.cor);
    const sigBytes = c.sig ? hexParaBytes(c.sig) : null;
    const cifraBytes = (c.versao || 1) >= 2 ? (c.cifra ? hexParaBytes(c.cifra) : null) : sigBytes;
    const cifraCx = seloCx + seloR + 18 + cifraLado / 2;
    if (cifraBytes) {
        cifraNoCanvas(ctx, cifraBytes, cifraCx, seloCy, cifraLado / 2, INK);
        ctx.fillStyle = MUTED;
        ctx.font = fonte(14);
        ctx.textBaseline = "alphabetic";
        textoEspacado(ctx, "CIFRA LEGITT", cifraCx + cifraLado / 2, seloCy + cifraLado / 2 + 22, 2.4, "right");
        ctx.textAlign = "left";
    }
    if (temQr) {
        const qrX = W - P - qrLado;
        const qrY = seloCy - qrLado / 2;
        const desenhou = qrNoCanvas(ctx, link, qrX, qrY, qrLado, INK);
        if (desenhou) {
            ctx.fillStyle = MUTED;
            ctx.font = fonte(14);
            ctx.textBaseline = "alphabetic";
            textoEspacado(ctx, "CONFIRA", W - P, qrY + qrLado + 22, 2.4, "right");
            ctx.textAlign = "left";
        }
    }
    const assinaturas = [["Autenticador", c.autenticador]];
    if ((c.colaborador || "").trim())
        assinaturas.push(["Colaborador", c.colaborador]);
    const assLarg = 236;
    assinaturas.forEach(([papel, nome], i) => {
        const x = P + i * (assLarg + 30);
        ctx.fillStyle = INK;
        ctx.fillRect(x, assinaturasBase - 62, assLarg, 1.6);
        ctx.font = fonte(28);
        ctx.textAlign = "left";
        ctx.fillText(quebrar(ctx, nome || "—", assLarg, 1)[0], x, assinaturasBase - 28);
        ctx.fillStyle = MUTED;
        rotuloAjustado(ctx, papel.toUpperCase(), x, assinaturasBase - 4, assLarg, 4, 18);
    });
    /* --- faixa de veredito --- */
    ctx.fillStyle = v.cor;
    ctx.fillRect(P, faixaVerTopo, contW, faixaVerH);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = fonte(60);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(v.curto, P + 30, faixaVerTopo + faixaVerH / 2 + 2);
    ctx.font = fonte(22, MONO);
    ctx.textAlign = "right";
    ctx.globalAlpha = 0.88;
    ctx.fillText(`EMISSÃO ${fmtData(c.emissao)}`, W - P - 30, faixaVerTopo + faixaVerH / 2 - 14);
    ctx.fillText(`VALIDADE ${c.validade ? fmtData(c.validade) : "PERMANENTE"}`, W - P - 30, faixaVerTopo + faixaVerH / 2 + 18);
    ctx.globalAlpha = 1;
    /* --- rodapé: contato para conferência --- */
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillStyle = MUTED;
    const igLado = 22;
    const igX = P;
    const igY = rodapeY - igLado + 3;
    glifoInstagram(ctx, igX, igY, igLado, MUTED);
    ctx.font = fonte(19, MONO);
    ctx.fillText("@legitt.br", igX + igLado + 10, rodapeY);
    if (!negativo && (c.link || "").trim()) {
        ctx.font = fonte(18);
        ctx.textAlign = "right";
        ctx.fillText("Aponte a câmera para o QR e confira este certificado", W - P, rodapeY);
        ctx.textAlign = "left";
    }
    /* --- moldura --- */
    ctx.strokeStyle = HAIR;
    ctx.lineWidth = 1;
    ctx.strokeRect(20.5, 20.5, W - 41, H - 41);
}
async function gerarImagem(c, cache) {
    /* certificado antigo importado: a imagem é a original, nunca redesenhada */
    if (c.imagemOriginal)
        return c.imagemOriginal;
    const fotos = c.fotos || [];
    const imgs = await Promise.all(fotos.map((f) => carregarImg(f.src, cache)));
    const cv = document.createElement("canvas");
    cv.width = IMG_W * DPR;
    cv.height = IMG_H * DPR;
    const ctx = cv.getContext("2d");
    ctx.scale(DPR, DPR);
    desenharCertificado(ctx, c, imgs, IMG_W, IMG_H);
    return cv.toDataURL("image/jpeg", 0.92);
}

export {
  INK,
  PAPER,
  HAIR,
  MUTED,
  OXBLOOD,
  VERDE,
  IMG_W,
  IMG_H,
  DPR,
  VEREDITOS,
  CATEGORIAS,
  MODELOS,
  CONSERVACAO,
  PONTOS,
  IRREGULARIDADES,
  METODOS,
  RESPONSAVEIS,
  PRESETS,
  novoId,
  hoje,
  addMeses,
  fmtData,
  comprimirImagem,
  montarPdf,
  montarZip,
  baixar,
  hexParaBytes,
  bytesParaHex,
  codigoDaAssinatura,
  normalizarNome,
  msgCodigo,
  msgCifra,
  VERSAO_CERT,
  desenharCertificado,
  gerarImagem,
  dimensoesJpeg,
  /* usados pelo desenho novo (modelo.ts) */
  MONO, fonte, carregarImg, cobrir, marcaNoCanvas, marcaLargura, textoEspacado, rotuloAjustado, cifraNoCanvas, glifoInstagram, qrMatriz,
};
