import { describe, it, expect } from 'vitest'
import {
  chooserOptions, looksLikeOptionsRejection, normalizeMac, macFor, withMac,
  parseLastCube, findLastDevice, collectServices,
} from './cube_devices'

const GAN_REQUEST = {
  filters: [{ namePrefix: 'GAN' }, { namePrefix: 'MG' }, { namePrefix: 'AiCube' }],
  optionalServices: ['6e400001-b5a3-f393-e0a9-e50e24dc4179'],
  optionalManufacturerData: [1, 2],
}
const QIYI_REQUEST = {
  filters: [{ namePrefix: 'QY-QYSC' }],
  optionalServices: [0xfff0],
}

describe('chooserOptions', () => {
  it('keeps the library request (cubes only) on Chromium', () => {
    expect(chooserOptions(GAN_REQUEST, { showAll: false, chromium: true })).toBe(GAN_REQUEST)
  })

  it('lists every device on request, keeping manufacturer data on Chromium', () => {
    expect(chooserOptions(GAN_REQUEST, { showAll: true, chromium: true })).toEqual({
      acceptAllDevices: true,
      optionalServices: ['6e400001-b5a3-f393-e0a9-e50e24dc4179'],
      optionalManufacturerData: [1, 2],
    })
  })

  it('lists every device without Chromium-only members elsewhere', () => {
    expect(chooserOptions(QIYI_REQUEST, { showAll: false, chromium: false })).toEqual({
      acceptAllDevices: true,
      optionalServices: ['0000fff0-0000-1000-8000-00805f9b34fb'],
    })
  })

  it('collects services from filters too', () => {
    expect(collectServices({ filters: [{ services: [0x180f] }], optionalServices: ['abc'] }))
      .toEqual(['0000180f-0000-1000-8000-00805f9b34fb', 'abc'])
  })
})

describe('looksLikeOptionsRejection', () => {
  it('retries only when the browser refused the request shape', () => {
    expect(looksLikeOptionsRejection(new TypeError('x'))).toBe(true)
    expect(looksLikeOptionsRejection({ name: 'Error', message: 'Request payload could not be parsed' })).toBe(true)
    expect(looksLikeOptionsRejection({ name: 'NotFoundError', message: 'User cancelled the requestDevice() chooser.' })).toBe(false)
    expect(looksLikeOptionsRejection(null)).toBe(false)
  })
})

describe('remembered MAC addresses', () => {
  it('normalizes and rejects', () => {
    expect(normalizeMac(' ab-cd-ef-12-34-56 ')).toBe('AB:CD:EF:12:34:56')
    expect(normalizeMac('AB:CD')).toBe(null)
    expect(normalizeMac(42)).toBe(null)
  })

  it('stores per cube name, for any brand', () => {
    let book = withMac({}, 'GANic4_1234', 'aa:bb:cc:dd:ee:ff')
    book = withMac(book, 'WCU_MY32_ABCD', '11:22:33:44:55:66')
    expect(macFor(book, 'GANic4_1234')).toBe('AA:BB:CC:DD:EE:FF')
    expect(macFor(book, 'WCU_MY32_ABCD')).toBe('11:22:33:44:55:66')
    expect(macFor(book, 'other')).toBe(null)
  })

  it('ignores unusable input and corrupt books', () => {
    expect(withMac({ a: 'nope', b: '11:22:33:44:55:66' }, 'c', 'bad')).toEqual({ b: '11:22:33:44:55:66' })
    expect(withMac('{kaputt', 'c', '11:22:33:44:55:66')).toEqual({ c: '11:22:33:44:55:66' })
    expect(macFor([1, 2], 'a')).toBe(null)
    expect(macFor({ a: '11:22:33:44:55:66' }, null)).toBe(null)
  })
})

describe('the last cube', () => {
  it('parses only complete records', () => {
    expect(parseLastCube({ id: 'x', name: 'GAN', brand: 'gan' })).toEqual({ id: 'x', name: 'GAN', brand: 'gan' })
    expect(parseLastCube({ id: 'x', brand: 'rubik' })).toBe(null)
    expect(parseLastCube({ name: 'GAN', brand: 'gan' })).toBe(null)
    expect(parseLastCube('{kaputt')).toBe(null)
  })

  it('is found among the devices the browser still allows, by id', () => {
    const last = { id: 'b', name: 'QY-QYSC-S-1234', brand: 'moyu' as const }
    const devices = [{ id: 'a' }, { id: 'b' }]
    expect(findLastDevice(devices, last)).toBe(devices[1])
    expect(findLastDevice([{ id: 'a' }], last)).toBe(null)
    expect(findLastDevice(devices, null)).toBe(null)
  })
})
