import type { PlannedUnit } from '../../domain/entities/catalog'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function formatMoney(cents: number): string {
  return currency.format(cents / 100)
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

export function formatQuantity(quantity: number, unit: PlannedUnit): string {
  const amount = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(quantity)
  if (unit === 'pacote') return `${amount} pacote${quantity === 1 ? '' : 's'}`
  const label = unit === 'l' ? 'L' : unit === 'unidade' ? 'un.' : unit
  return `${amount} ${label}`
}

/** Valor em reais (texto editável) a partir de centavos, ex.: 1234 -> "12,34". */
export function centsToInputValue(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

/** ISO -> valor de input datetime-local no fuso local. */
export function toDateTimeLocalValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
