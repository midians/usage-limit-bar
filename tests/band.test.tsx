import { expect, mock, test } from 'claude-code/testing'

const SLOT = { plugin: 'usage-limit-bar', component: 'SessionMode', props: { modes: [] } } as const

function usage(rateLimits: { kind: string; percentUsed: number; resetsAt?: string }[]) {
  return () => ({ value: { startedAt: 0, context: {} as never, rateLimits } })
}

function engine(on: Parameters<Parameters<typeof test>[1]>[1]) {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
}

test('the footer draws the 5-hour figure', async ($, on) => {
  mock.store(on)
  on('session.usage', usage([{ kind: 'five_hour', percentUsed: 22, resetsAt: '2099-11-06T21:40:00Z' }]))
  engine(on)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...SLOT, surface })
    expect((await ui.find({ type: 'Text', text: /22%/ }))?.text).toContain('22%')
    expect((await ui.find({ type: 'Text', text: /━/ }))?.text).toMatch(/━/)
    await ui.unmount()
  }
})

test('a session with no reply yet shows the last remembered figure', async ($, on) => {
  mock.store(on, { lastFiveHour: { kind: 'five_hour', percentUsed: 53, resetsAt: '2099-11-06T21:40:00Z' } })
  on('session.usage', usage([]))
  engine(on)
  const ui = await $.ui.mount({ ...SLOT, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /53%/ }))?.text).toContain('53%')
  await ui.unmount()
})

test('a remembered window that has reset shows 0%', async ($, on) => {
  mock.store(on, { lastFiveHour: { kind: 'five_hour', percentUsed: 53, resetsAt: '2000-01-01T00:00:00Z' } })
  on('session.usage', usage([]))
  engine(on)
  const ui = await $.ui.mount({ ...SLOT, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /0%/ }))?.text).toContain('5h 0%')
  await ui.unmount()
})

// An engine that draws the mode labels the way the footer does.
function modesEngine(on: Parameters<Parameters<typeof test>[1]>[1]) {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    const modes = (e.props as { modes?: readonly string[] }).modes ?? []
    return modes.length ? <Text dimColor>{modes.join(' & ')}</Text> : null
  })
}

test('a footer mod after this one keeps its label next to the bar', async ($, on) => {
  mock.store(on)
  on('session.usage', usage([{ kind: 'five_hour', percentUsed: 40 }]))
  // Beneath the bar: another mod (Model Selector) adds its label, then the engine draws the modes.
  // A test registers ui.render once, so the two are one hook here.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    const modes = [...((e.props as { modes?: readonly string[] }).modes ?? []), 'Haiku Low']
    return <Text dimColor>{modes.join(' & ')}</Text>
  })
  const ui = await $.ui.mount({ ...SLOT, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Haiku Low/ }))?.text).toContain('Haiku Low')
  expect((await ui.find({ type: 'Text', text: /40%/ }))?.text).toContain('5h 40%')
  await ui.unmount()
})

test('a label a mod before this one added still shows', async ($, on) => {
  mock.store(on)
  on('session.usage', usage([{ kind: 'five_hour', percentUsed: 40 }]))
  modesEngine(on)
  const ui = await $.ui.mount({ ...SLOT, props: { modes: ['Haiku Low'] }, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Haiku Low/ }))?.text).toContain('Haiku Low')
  expect((await ui.find({ type: 'Text', text: /40%/ }))?.text).toContain('5h 40%')
  await ui.unmount()
})

test('with nothing remembered the bar still shows, empty', async ($, on) => {
  mock.store(on)
  on('session.usage', usage([]))
  engine(on)
  const ui = await $.ui.mount({ ...SLOT, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /5h –%/ }))?.text).toMatch(/━/)
  await ui.unmount()
})

test('the reset time shows in 12-hour format by default', async ($, on) => {
  mock.store(on)
  on('session.usage', usage([{ kind: 'five_hour', percentUsed: 40, resetsAt: '2099-11-06T21:40:00Z' }]))
  engine(on)
  const ui = await $.ui.mount({ ...SLOT, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /↻/ }))?.text).toMatch(/↻\d{1,2}:40(AM|PM)/)
  await ui.unmount()
})

test('/usage-clock 24 switches the reset time to 24-hour format, and 12 back', async ($, on) => {
  mock.store(on)
  on('session.usage', usage([{ kind: 'five_hour', percentUsed: 40, resetsAt: '2099-11-06T21:40:00Z' }]))
  engine(on)
  expect((await $.command.run({ command: 'usage-clock', args: '24' })).text).toContain('24-hour')
  let ui = await $.ui.mount({ ...SLOT, surface: 'desktop' })
  const t = (await ui.find({ type: 'Text', text: /↻/ }))?.text ?? ''
  expect(t).toMatch(/↻\d{2}:40/)
  expect(t).not.toMatch(/AM|PM/)
  await ui.unmount()
  expect((await $.command.run({ command: 'usage-clock', args: '12' })).text).toContain('12-hour')
  ui = await $.ui.mount({ ...SLOT, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /↻/ }))?.text).toMatch(/AM|PM/)
  await ui.unmount()
})

test('/usage-clock with no argument switches between the two', async ($, on) => {
  mock.store(on)
  expect((await $.command.run({ command: 'usage-clock' })).text).toContain('24-hour')
  expect((await $.command.run({ command: 'usage-clock' })).text).toContain('12-hour')
})
