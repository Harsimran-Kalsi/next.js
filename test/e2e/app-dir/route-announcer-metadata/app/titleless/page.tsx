import { connection } from 'next/server'

export async function generateMetadata() {
  await connection()
  return {}
}

export default async function Page() {
  await connection()
  return <h2>Titleless page</h2>
}
