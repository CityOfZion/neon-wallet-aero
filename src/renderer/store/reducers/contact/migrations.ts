export const contactMigrations = {
  0: (state: any) => ({
    ...state,
    data: (state.data || []).reduce((accumulator: any[], contact: any) => {
      const addresses = (contact.addresses || []).filter((address: any) => address.blockchain !== 'neoLegacy')

      if (addresses.length === 0 && contact.addresses?.length > 0) return accumulator

      accumulator.push({ ...contact, addresses })

      return accumulator
    }, []),
  }),
}
