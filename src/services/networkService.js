// @ts-check
/**
 * Adresses réseau du serveur, pour inviter des téléphones à se connecter (QR code).
 *
 * @module services/networkService
 */
import os from 'node:os';
import { isLoopbackHost } from '../config/index.js';

/** Valeurs de HOST qui écoutent sur toutes les cartes réseau. */
const ANY_HOSTS = new Set(['0.0.0.0', '::']);
/** Adresses auto-attribuées par Windows à une carte sans réseau : injoignables. */
const LINK_LOCAL_PREFIX = '169.254.';
/** Noms des cartes réseau virtuelles (machines virtuelles, WSL…) : rarement celles des invités. */
const VIRTUAL_ADAPTER = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Bluetooth|Tailscale|ZeroTier/i;

/**
 * @typedef {object} NetworkAddresses
 * @property {boolean} isOpen      false : serveur réservé à ce PC (HOST = boucle locale).
 * @property {string[]} urls       Adresses à donner aux invités, la plus probable en tête.
 * @property {boolean} publicRead  false : les invités devront saisir la clé de lecture.
 */

/**
 * @typedef {object} Network
 * @property {(requestHost: string) => NetworkAddresses} getAddresses
 */

/**
 * IPv4 externes de la machine (ni boucle locale, ni IPv6, ni auto-attribuées), les cartes
 * virtuelles en dernier.
 * @param {typeof os.networkInterfaces} networkInterfaces
 * @returns {string[]}
 */
function externalIpv4(networkInterfaces) {
  const entries = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
    (addresses ?? [])
      .filter(({ family, internal }) => family === 'IPv4' && !internal)
      .filter(({ address }) => !address.startsWith(LINK_LOCAL_PREFIX))
      .map(({ address }) => ({ address, isVirtual: VIRTUAL_ADAPTER.test(name) })),
  );
  const real = entries.filter((entry) => !entry.isVirtual);
  const virtual = entries.filter((entry) => entry.isVirtual);
  return [...real, ...virtual].map(({ address }) => address);
}

/**
 * @param {object} options
 * @param {string} options.host        HOST de la configuration.
 * @param {number} options.port
 * @param {boolean} options.publicRead
 * @param {typeof os.networkInterfaces} [options.networkInterfaces]  Remplaçable en test.
 * @returns {Network}
 */
export function createNetwork({
  host,
  port,
  publicRead,
  networkInterfaces = os.networkInterfaces,
}) {
  return {
    getAddresses(requestHost) {
      if (isLoopbackHost(host)) return { isOpen: false, urls: [], publicRead };
      const addresses = ANY_HOSTS.has(host) ? externalIpv4(networkInterfaces) : [host];
      // L'adresse par laquelle le navigateur est arrivé marche forcément : en tête.
      const sorted = [
        ...addresses.filter((address) => address === requestHost),
        ...addresses.filter((address) => address !== requestHost),
      ];
      return {
        isOpen: true,
        urls: sorted.map((address) => `http://${address}:${port}/`),
        publicRead,
      };
    },
  };
}
