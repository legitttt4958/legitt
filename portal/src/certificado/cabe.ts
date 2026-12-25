// Data de São Paulo.

/** Hoje em São Paulo (AAAA-MM-DD), a qualquer hora e em qualquer aparelho. */
export const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
