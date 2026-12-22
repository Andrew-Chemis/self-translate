import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { launch, MOBILE, makeEnv, shot } from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

describe('Costs', () => {
  it('has a header row on both tables and a bold total', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Costs' }).click()
      await e.page.locator('table.costs').first().waitFor()
      assert.equal(await e.page.locator('table.costs thead').count(), 2)
      const weight = await e.page
        .locator('tr.total th')
        .evaluate((el) => getComputedStyle(el).fontWeight)
      assert.ok(Number(weight) >= 600)
      await shot(e, 'costs')
    } finally {
      await e.close()
    }
  })
})

describe('Boot and offline', () => {
  it('shows a friendly boot error with a Retry that recovers', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.configError = true
      await e.go('/')
      const alert = e.page.getByRole('alert')
      await alert.waitFor()
      assert.match(
        await alert.innerText(),
        /Could not reach Self-translate\. Check your connection and reload\./,
      )
      assert.doesNotMatch(await e.page.locator('body').innerText(), /Failed to fetch/)
      await shot(e, 'boot-error')
      e.state.configError = false
      await e.page.getByRole('button', { name: 'Retry' }).click()
      await e.page.locator('.examples').waitFor()
    } finally {
      await e.close()
    }
  })

  it('offers a reload when a screen cannot be fetched, and keeps the tabs', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.route(/\/assets\/Costs-/, (route) => route.abort())
      await e.page.getByRole('button', { name: 'Costs' }).click()
      await e.page.getByText('This screen could not be opened.').waitFor({ timeout: 5000 })
      await shot(e, 'screen-error')
      await e.page.getByRole('button', { name: 'Speak', exact: true }).click()
      await e.page.locator('.examples').waitFor()
      await e.page.getByRole('button', { name: 'Costs' }).click()
      await e.page.unroute(/\/assets\/Costs-/)
      await e.page.getByRole('button', { name: 'Reload' }).click()
      await e.page.getByRole('button', { name: 'Costs' }).click()
      await e.page.locator('table.costs').first().waitFor()
    } finally {
      await e.close()
    }
  })

  it('shows an offline banner', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.ctx.setOffline(true)
      await e.page.getByText('You are offline').waitFor()
      await e.ctx.setOffline(false)
      await e.page.getByText('You are offline').waitFor({ state: 'detached' })
    } finally {
      await e.close()
    }
  })
})

describe('Sign up copy', () => {
  it('invites a free account to save and practice again', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await e.page.getByRole('button', { name: /Create an account/ }).click()
      await e.page
        .getByText('Create a free account to save your sentences and practice them again.')
        .waitFor()
    } finally {
      await e.close()
    }
  })
})

describe('Google sign-in', () => {
  it('signs a learner in from the sign-in page', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      await e.go('/')
      await e.page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await e.page.getByRole('button', { name: 'Continue with Google' }).waitFor()
      await shot(e, 'sign-in-google')
      await e.page.getByRole('button', { name: 'Continue with Google' }).click()
      await e.page.getByRole('button', { name: 'Account', exact: true }).waitFor()
    } finally {
      await e.close()
    }
  })

  it('says so when Google sign-in is not set up', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.authError = { code: 'PROVIDER_NOT_FOUND', message: 'Provider not found' }
      await e.go('/')
      await e.page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await e.page.getByRole('button', { name: 'Continue with Google' }).click()
      await e.page.getByText('Google sign-in is not set up here.').waitFor()
    } finally {
      await e.close()
    }
  })

  it('deletes an account without a password after signing in with Google again', async () => {
    const e = await makeEnv({ browser, ...MOBILE })
    try {
      e.state.signedIn = true
      e.state.googleOnly = true
      await e.go('/')
      await e.page.getByRole('button', { name: 'Account', exact: true }).click()
      await e.page.getByRole('button', { name: 'Delete account' }).click()
      assert.equal(await e.page.getByText('Change password').count(), 0)
      assert.equal(await e.page.getByLabel('Your password').count(), 0)
      await shot(e, 'delete-google-1')
      await e.page.getByRole('button', { name: 'Continue with Google' }).click()
      await e.page.getByText('Delete the account for').waitFor()
      assert.equal(new URL(e.page.url()).search, '')
      await shot(e, 'delete-google-2')
      const sent = e.page.waitForRequest('**/api/account/delete')
      await e.page.getByRole('button', { name: 'Delete it for good' }).click()
      assert.deepEqual((await sent).postDataJSON(), {})
    } finally {
      await e.close()
    }
  })
})
