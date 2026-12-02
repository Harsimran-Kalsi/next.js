import { getTitle } from './value'
import { RefreshButton } from './refresh-button'

export async function generateMetadata() {
  return { title: await getTitle() }
}

export default async function Page() {
  const title = await getTitle()
  return (
    <>
      <p id="refresh-title">{title}</p>
      <RefreshButton />
    </>
  )
}
