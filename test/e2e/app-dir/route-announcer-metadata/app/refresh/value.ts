import { cache } from 'react'
import { connection } from 'next/server'
import { randomUUID } from 'node:crypto'

export const getTitle = cache(async () => {
  await connection()
  return `Refresh ${randomUUID()}`
})
