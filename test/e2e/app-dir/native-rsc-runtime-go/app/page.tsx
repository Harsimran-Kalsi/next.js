import {
  Describe,
  Explode,
  ExplodeLater,
  Greet,
  JSON as toJSON,
  Meet,
  Refuse,
  RefuseLater,
} from '../greet/greet.go'

export default async function Page() {
  // An async page, like the native-rsc-runtime suite's: the render waits on a timer
  // before it calls Go.
  await new Promise((resolve) => setTimeout(resolve, 1))
  // Pages on the runtime can't read the request yet, so the tests restart the server
  // with GO_CALL to make a failing call.
  if (process.env.GO_CALL === 'panic') {
    return <p>{Explode('the gopher tripped')}</p>
  }
  if (process.env.GO_CALL === 'error') {
    return <p>{Refuse('not today')}</p>
  }
  if (process.env.GO_CALL === 'async-panic') {
    return <p>{await ExplodeLater('the gopher tripped later')}</p>
  }
  if (process.env.GO_CALL === 'async-error') {
    return <p>{await RefuseLater('not today')}</p>
  }
  // Async functions run on goroutines, so two calls can wait for each other.
  const meetings = await Promise.all([Meet('a'), Meet('b')])
  const person = Describe('Andrew')
  const frozen = [person, person.tags, person.address].every((value) =>
    Object.isFrozen(value)
  )
  let threw = false
  try {
    person.tags.push('mutant')
  } catch {
    threw = true
  }
  return (
    <>
      <p id="greeting">{Greet('Andrew')}</p>
      <p id="person">{JSON.stringify(person)}</p>
      <p id="frozen">{`frozen: ${frozen}, push threw: ${threw}`}</p>
      <p id="meetings">{meetings.join(', ')}</p>
      <p id="json">{toJSON({ gopher: 'yes' })}</p>
    </>
  )
}
