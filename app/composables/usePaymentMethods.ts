/**
 * Moyens de paiement réellement configurés (GET /api/public/payment-methods), partagés entre dons et billets.
 * Chargés à la demande (`load`) : la fenêtre de don est présente sur toutes les pages.
 */
export function usePaymentMethods() {
  const { data, execute, status } = useFetch<{ data: { stripe: boolean, kkiapay: boolean, kkiapaySandbox: boolean } }>('/api/public/payment-methods', {
    key: 'payment-methods',
    server: false,
    immediate: false,
  })
  const methods = computed(() => data.value?.data)
  function load() {
    if (!methods.value && status.value !== 'pending') return execute()
  }
  return { methods, load }
}
