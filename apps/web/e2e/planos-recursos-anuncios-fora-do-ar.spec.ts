import { test, expect } from '@playwright/test'

/**
 * Os Anúncios (Meta Ads e Google Ads) fora do ar por enquanto (o Heitor,
 * 2026-12-14: "a de anuncios, pode desabilitar por hora, ainda nao estamos
 * homologados pra isso e ela nao funciona"). A Admin da rede, que vê tudo, não
 * tem a entrada no menu, não abre a tela e não vê a conexão em Integrações.
 * As Notificações e os Templates, que dividem o grupo Marketing, seguem.
 */

test('a Admin da rede não vê os Anúncios: menu, tela e Integrações', async ({ page }) => {
  await page.goto('/admin/dashboard')
  const menu = page.getByRole('complementary').getByRole('navigation')
  await expect(menu.getByRole('link', { name: 'Notificações', exact: true })).toHaveCount(1)
  await expect(menu.getByRole('link', { name: 'Anúncios', exact: true })).toHaveCount(0)
  await expect(page.getByText('Conecte o Meta Ads')).toHaveCount(0)

  await page.goto('/admin/marketing')
  await expect(page.getByText('Você não tem acesso a esta área')).toBeVisible({ timeout: 20_000 })

  await page.goto('/admin/settings?tab=integrations')
  await expect(page.getByText('WhatsApp', { exact: false }).first()).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Meta Ads', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Google Ads', { exact: true })).toHaveCount(0)
})
