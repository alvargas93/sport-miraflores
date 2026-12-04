// Los precios de los bonos viven en la base de datos:
// · bonos.price       → precio actual de cada tipo de bono
// · user_bonos.price  → precio congelado del bono de un socio en un mes
//   (lo rellena un trigger al asignar/cambiar el bono; NULL si se quitó)

export function formatEuros(amount) {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(amount)
}
