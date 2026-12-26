// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createNetwork } from '../../src/services/networkService.js';

/** Cartes réseau factices : Wi-Fi, carte virtuelle, boucle locale, IPv6. */
const fakeInterfaces = () =>
  /** @type {ReturnType<typeof import('node:os').networkInterfaces>} */ ({
    'Wi-Fi': [
      { address: '192.168.1.10', family: 'IPv4', internal: false },
      { address: 'fe80::1', family: 'IPv6', internal: false },
    ],
    'vEthernet (WSL)': [{ address: '172.20.0.1', family: 'IPv4', internal: false }],
    'Loopback Pseudo-Interface 1': [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
  });

/**
 * @param {string} host
 * @param {boolean} [publicRead]
 */
const network = (host, publicRead = true) =>
  createNetwork({ host, port: 3000, publicRead, networkInterfaces: fakeInterfaces });

describe('createNetwork().getAddresses', () => {
  it('liste les IPv4 réseau quand le serveur écoute sur toutes les adresses', () => {
    assert.deepEqual(network('0.0.0.0').getAddresses('127.0.0.1'), {
      isOpen: true,
      urls: ['http://192.168.1.10:3000/', 'http://172.20.0.1:3000/'],
      publicRead: true,
    });
  });

  it('écarte les adresses auto-attribuées 169.254.x.x (carte sans réseau)', () => {
    const withLinkLocal = () => ({
      ...fakeInterfaces(),
      Ethernet: [{ address: '169.254.123.55', family: 'IPv4', internal: false }],
    });
    const urls = createNetwork({
      host: '0.0.0.0',
      port: 3000,
      publicRead: true,
      networkInterfaces: /** @type {any} */ (withLinkLocal),
    }).getAddresses('127.0.0.1').urls;
    assert.deepEqual(urls, ['http://192.168.1.10:3000/', 'http://172.20.0.1:3000/']);
  });

  it('place les cartes virtuelles (WSL, VirtualBox…) après les vraies cartes', () => {
    const virtualFirst = () => ({
      'vEthernet (Default Switch)': [{ address: '172.31.80.1', family: 'IPv4', internal: false }],
      'VirtualBox Host-Only Network': [
        { address: '192.168.56.1', family: 'IPv4', internal: false },
      ],
      'Wi-Fi': [{ address: '192.168.1.10', family: 'IPv4', internal: false }],
    });
    const urls = createNetwork({
      host: '0.0.0.0',
      port: 3000,
      publicRead: true,
      networkInterfaces: /** @type {any} */ (virtualFirst),
    }).getAddresses('localhost').urls;
    assert.deepEqual(urls, [
      'http://192.168.1.10:3000/',
      'http://172.31.80.1:3000/',
      'http://192.168.56.1:3000/',
    ]);
  });

  it('met en tête l’adresse par laquelle le navigateur est arrivé', () => {
    assert.deepEqual(network('0.0.0.0').getAddresses('172.20.0.1').urls, [
      'http://172.20.0.1:3000/',
      'http://192.168.1.10:3000/',
    ]);
  });

  it('ne propose que l’adresse précise choisie dans HOST', () => {
    assert.deepEqual(network('192.168.1.10').getAddresses('192.168.1.10').urls, [
      'http://192.168.1.10:3000/',
    ]);
  });

  it('signale un serveur réservé à ce PC', () => {
    assert.deepEqual(network('127.0.0.1').getAddresses('127.0.0.1'), {
      isOpen: false,
      urls: [],
      publicRead: true,
    });
  });

  it('indique si la consultation demande une clé', () => {
    assert.equal(network('0.0.0.0', false).getAddresses('127.0.0.1').publicRead, false);
  });
});
