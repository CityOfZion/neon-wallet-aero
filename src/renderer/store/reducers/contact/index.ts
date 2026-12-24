import type { CaseReducerActions } from '@reduxjs/toolkit'
import { createSlice } from '@reduxjs/toolkit'
import type { PersistConfig } from 'redux-persist'
import { createMigrate, persistReducer } from 'redux-persist'
import { localStorage } from 'redux-persist-webextension-storage'

import type { TContact, TContactEncryptedAddress } from '@shared/types/store'

import { contactMigrations } from './migrations'
import { contactSliceReducers } from './reducer'

export type TContactReducer = {
  data: TContact<TContactEncryptedAddress>[]
}

export let contactReducerActions: CaseReducerActions<typeof contactSliceReducers, string>

export function getContactReducer() {
  const contactReducerInitialState = {
    data: [],
  } as TContactReducer

  const contactReducerConfig: PersistConfig<TContactReducer> = {
    key: 'contactReducer',
    storage: localStorage,
    version: 0,
    migrate: createMigrate(contactMigrations),
  }

  const contactSlice = createSlice({
    name: contactReducerConfig.key,
    initialState: contactReducerInitialState,
    reducers: contactSliceReducers,
  })

  contactReducerActions = contactSlice.actions

  return persistReducer(contactReducerConfig, contactSlice.reducer)
}
