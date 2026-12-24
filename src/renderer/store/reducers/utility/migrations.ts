export const utilityMigrations = {
  0: (state: any) => {
    const { neoLegacy: _hiddenTokens, ...hiddenTokensByBlockchain } = state.data.hiddenTokensByBlockchain || {}
    const { neoLegacy: _lastIndexes, ...lastIndexesByWallet } = state.data.lastIndexesByWallet || {}

    return {
      ...state,
      data: {
        ...state.data,
        hiddenTokensByBlockchain,
        lastIndexesByWallet,
      },
    }
  },
}
