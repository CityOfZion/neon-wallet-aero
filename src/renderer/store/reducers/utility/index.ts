import type { CaseReducerActions } from '@reduxjs/toolkit'
import { createSlice } from '@reduxjs/toolkit'
import type { PersistConfig } from 'redux-persist'
import { createMigrate, persistReducer } from 'redux-persist'
import { localStorage } from 'redux-persist-webextension-storage'

import type { TUseTransactionsTransaction } from '@shared/types/hooks'
import type { THiddenTokenByBlockchain, TLastIndexesByWallet } from '@shared/types/store'

import { utilityMigrations } from './migrations'
import { utilitySliceReducers } from './reducers'

export type TUtilityReducer = {
  memoryData: {
    pendingTransactions: TUseTransactionsTransaction[]
  }
  data: {
    encryptedLoginControl?: string
    lastIndexesByWallet: TLastIndexesByWallet
    hiddenTokensByBlockchain: THiddenTokenByBlockchain
  }
}

export let utilityReducerActions: CaseReducerActions<typeof utilitySliceReducers, string>

export function getUtilityReducer() {
  const utilityReducerInitialState: TUtilityReducer = {
    memoryData: {
      pendingTransactions: [],
    },
    data: {
      encryptedLoginControl: undefined,
      lastIndexesByWallet: {},
      hiddenTokensByBlockchain: {},
    },
  }

  const utilityReducerConfig: PersistConfig<TUtilityReducer> = {
    key: 'utilityReducer',
    storage: localStorage,
    blacklist: ['memoryData'],
    version: 0,
    migrate: createMigrate(utilityMigrations),
  }

  const utilitySlice = createSlice({
    name: 'utilityReducer',
    initialState: utilityReducerInitialState,
    reducers: utilitySliceReducers,
  })

  utilityReducerActions = utilitySlice.actions

  return persistReducer(utilityReducerConfig, utilitySlice.reducer)
}
