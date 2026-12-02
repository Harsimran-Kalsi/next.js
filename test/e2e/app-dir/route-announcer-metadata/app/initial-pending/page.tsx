import { connection } from 'next/server'

export async function generateMetadata() {
  await connection()
  // Deliberately leave the initial metadata pending until navigation aborts it.
  return new Promise<never>(() => {})
}

export default async function Page() {
  await connection()
  return <h2>Initial page with pending metadata</h2>
}
