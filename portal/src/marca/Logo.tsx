// Logo "legitt": os mesmos traços do aplicativo de certificados.
// Nunca escrever a logo com uma fonte e nunca pôr ponto depois do nome.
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

export function Logo({ altura = 28, cor = "currentColor", rotulo = "legitt" }: { altura?: number; cor?: string; rotulo?: string }) {
  return (
    <svg
      viewBox="0 0 486 300" height={altura} width={(altura * 486) / 300}
      style={{ overflow: "visible" }} fill="none" stroke={cor} strokeWidth={MARCA_TRACO}
      strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={rotulo}
    >
      {MARCA_TRACOS.map((d) => <path key={d} d={d} />)}
      <circle cx={MARCA_PONTO.x} cy={MARCA_PONTO.y} r={MARCA_PONTO.r} fill={cor} stroke="none" />
    </svg>
  );
}
