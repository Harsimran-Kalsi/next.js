import { connection } from 'next/server'

export async function generateMetadata() {
  await connection()
  // Keep metadata pending after the page shell can render.
  await new Promise((resolve) => setTimeout(resolve, 400))
  return { title: 'Streamed page' }
}

export default async function Page() {
  await connection()
  return <h2 id="streamed-page">Streamed page</h2>
}
