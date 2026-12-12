import type { Severity, UnifiedEvent } from '../types.js';

interface PcapGlobalHeader {
  littleEndian: boolean;
  nanoSeconds: boolean;
  linkType: number;
}

function formatIpv4(buf: Buffer, offset: number): string {
  return `${buf[offset]}.${buf[offset + 1]}.${buf[offset + 2]}.${buf[offset + 3]}`;
}

function formatIpv6(buf: Buffer, offset: number): string {
  const parts: string[] = [];
  for (let i = 0; i < 16; i += 2) {
    parts.push(buf.readUInt16BE(offset + i).toString(16));
  }
  return parts.join(':');
}

function decodeTcpFlags(flagsByte: number): string {
  const flags: string[] = [];
  if (flagsByte & 0x02) flags.push('SYN');
  if (flagsByte & 0x10) flags.push('ACK');
  if (flagsByte & 0x04) flags.push('RST');
  if (flagsByte & 0x01) flags.push('FIN');
  if (flagsByte & 0x08) flags.push('PSH');
  if (flagsByte & 0x20) flags.push('URG');
  return flags.length > 0 ? flags.join('-') : 'NONE';
}

function dissectPacket(
  pkt: Buffer,
  linkType: number,
  origLen: number,
  timestampMs: number,
  id: number,
): UnifiedEvent {
  let offset = 0;

  // Determine network layer offset & ethertype based on linkType
  let etherType = 0;
  if (linkType === 1) {
    // Ethernet II (14 bytes, or 18 bytes with 802.1Q VLAN tag)
    if (pkt.length < 14) {
      return makeFallbackPacketEvent(id, timestampMs, origLen, 'TRUNCATED_ETH', pkt);
    }
    etherType = pkt.readUInt16BE(12);
    offset = 14;
    if (etherType === 0x8100 && pkt.length >= 18) {
      etherType = pkt.readUInt16BE(16);
      offset = 18;
    }
  } else if (linkType === 113) {
    // Linux cooked capture (SLL) 16 bytes
    if (pkt.length < 16) {
      return makeFallbackPacketEvent(id, timestampMs, origLen, 'TRUNCATED_SLL', pkt);
    }
    etherType = pkt.readUInt16BE(14);
    offset = 16;
  } else if (linkType === 101 || linkType === 0) {
    // Raw IP or BSD Loopback
    if (linkType === 0) offset = 4;
    if (pkt.length <= offset) {
      return makeFallbackPacketEvent(id, timestampMs, origLen, 'TRUNCATED_RAW', pkt);
    }
    const version = pkt[offset] >> 4;
    etherType = version === 6 ? 0x86dd : 0x0800;
  } else {
    return makeFallbackPacketEvent(id, timestampMs, origLen, `LINK_${linkType}`, pkt);
  }

  if (etherType === 0x0806) {
    // ARP
    return {
      id,
      timestamp: new Date(timestampMs).toISOString(),
      timestampMs,
      severity: 'INFO',
      source: 'L2-ARP',
      destination: 'broadcast',
      protocolOrMethod: 'ARP',
      statusOrFlag: 'ARP',
      latencyMs: null,
      bytes: origLen,
      raw: `ARP frame len=${origLen} hex=${pkt.subarray(0, Math.min(24, pkt.length)).toString('hex')}`,
    };
  }

  let srcIp = 'unknown';
  let dstIp = 'unknown';
  let ipProto = 0;
  let transportOffset = offset;

  if (etherType === 0x0800) {
    // IPv4
    if (pkt.length < offset + 20) {
      return makeFallbackPacketEvent(id, timestampMs, origLen, 'TRUNCATED_IPV4', pkt);
    }
    const ihl = (pkt[offset] & 0x0f) * 4;
    ipProto = pkt[offset + 9];
    srcIp = formatIpv4(pkt, offset + 12);
    dstIp = formatIpv4(pkt, offset + 16);
    transportOffset = offset + Math.max(20, ihl);
  } else if (etherType === 0x86dd) {
    // IPv6
    if (pkt.length < offset + 40) {
      return makeFallbackPacketEvent(id, timestampMs, origLen, 'TRUNCATED_IPV6', pkt);
    }
    ipProto = pkt[offset + 6];
    srcIp = formatIpv6(pkt, offset + 8);
    dstIp = formatIpv6(pkt, offset + 24);
    transportOffset = offset + 40;
  } else {
    return makeFallbackPacketEvent(id, timestampMs, origLen, `ETH_0x${etherType.toString(16)}`, pkt);
  }

  let protocolOrMethod = `IP_${ipProto}`;
  let statusOrFlag = 'OK';
  let destination = dstIp;
  let severity: Severity = 'INFO';
  let portInfo = '';

  if (ipProto === 6 && pkt.length >= transportOffset + 14) {
    // TCP
    const srcPort = pkt.readUInt16BE(transportOffset);
    const dstPort = pkt.readUInt16BE(transportOffset + 2);
    const flagsByte = pkt[transportOffset + 13];
    const flagStr = decodeTcpFlags(flagsByte);
    protocolOrMethod = dstPort === 443 || srcPort === 443 ? 'TCP/TLS' : dstPort === 80 || srcPort === 80 ? 'TCP/HTTP' : 'TCP';
    statusOrFlag = flagStr;
    destination = `${dstIp}:${dstPort}`;
    portInfo = `${srcPort} -> ${dstPort}`;

    if ((flagsByte & 0x04) !== 0) {
      // RST packet
      severity = 'ERROR';
    } else if ((flagsByte & 0x02) !== 0 && (flagsByte & 0x10) === 0) {
      // Pure SYN (no ACK) -> tracked as WARN for scan/SYN-flood visibility, or INFO if normal
      severity = 'WARN';
    }
  } else if (ipProto === 17 && pkt.length >= transportOffset + 8) {
    // UDP
    const srcPort = pkt.readUInt16BE(transportOffset);
    const dstPort = pkt.readUInt16BE(transportOffset + 2);
    protocolOrMethod = dstPort === 53 || srcPort === 53 ? 'DNS' : dstPort === 443 ? 'QUIC' : 'UDP';
    statusOrFlag = 'DGRAM';
    destination = `${dstIp}:${dstPort}`;
    portInfo = `${srcPort} -> ${dstPort}`;
  } else if (ipProto === 1 && pkt.length >= transportOffset + 2) {
    // ICMP
    const icmpType = pkt[transportOffset];
    const icmpCode = pkt[transportOffset + 1];
    protocolOrMethod = 'ICMP';
    statusOrFlag = `TYPE_${icmpType}`;
    if (icmpType === 3 || icmpType === 11) {
      severity = 'WARN';
      statusOrFlag = icmpType === 3 ? `UNREACH_${icmpCode}` : `TTL_EXP`;
    }
  } else if (ipProto === 58) {
    protocolOrMethod = 'ICMPv6';
    statusOrFlag = 'ICMP6';
  }

  return {
    id,
    timestamp: new Date(timestampMs).toISOString(),
    timestampMs,
    severity,
    source: srcIp,
    destination,
    protocolOrMethod,
    statusOrFlag,
    latencyMs: null,
    bytes: origLen,
    raw: `${protocolOrMethod} ${srcIp} ${portInfo ? `(${portInfo}) ` : ''}-> ${destination} [${statusOrFlag}] len=${origLen}`,
  };
}

function makeFallbackPacketEvent(
  id: number,
  timestampMs: number,
  origLen: number,
  tag: string,
  pkt: Buffer,
): UnifiedEvent {
  return {
    id,
    timestamp: new Date(timestampMs).toISOString(),
    timestampMs,
    severity: 'UNKNOWN',
    source: 'raw',
    destination: tag,
    protocolOrMethod: 'PKT',
    statusOrFlag: tag,
    latencyMs: null,
    bytes: origLen,
    raw: `${tag} len=${origLen} hex=${pkt.subarray(0, Math.min(24, pkt.length)).toString('hex')}`,
  };
}

export class StreamingPcapParser {
  private buffer: Buffer = Buffer.alloc(0);
  private header: PcapGlobalHeader | null = null;
  private nextId = 1;
  private unparsedCount = 0;

  push(chunk: Buffer, onEvent: (ev: UnifiedEvent) => void): void {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);

    if (!this.header) {
      if (this.buffer.length < 24) return;
      const magicBE = this.buffer.readUInt32BE(0);
      let littleEndian = false;
      let nanoSeconds = false;

      if (magicBE === 0xa1b2c3d4) {
        littleEndian = false;
        nanoSeconds = false;
      } else if (magicBE === 0xd4c3b2a1) {
        littleEndian = true;
        nanoSeconds = false;
      } else if (magicBE === 0xa1b23c4d) {
        littleEndian = false;
        nanoSeconds = true;
      } else if (magicBE === 0x4d3cb2a1) {
        littleEndian = true;
        nanoSeconds = true;
      } else {
        throw new Error('Unsupported or corrupted PCAP global header');
      }

      const linkType = littleEndian ? this.buffer.readUInt32LE(20) : this.buffer.readUInt32BE(20);
      this.header = { littleEndian, nanoSeconds, linkType };
      this.buffer = this.buffer.subarray(24);
    }

    let offset = 0;
    const le = this.header.littleEndian;
    const ns = this.header.nanoSeconds;

    while (offset + 16 <= this.buffer.length) {
      const tsSec = le ? this.buffer.readUInt32LE(offset) : this.buffer.readUInt32BE(offset);
      const tsSub = le ? this.buffer.readUInt32LE(offset + 4) : this.buffer.readUInt32BE(offset + 4);
      const inclLen = le ? this.buffer.readUInt32LE(offset + 8) : this.buffer.readUInt32BE(offset + 8);
      const origLen = le ? this.buffer.readUInt32LE(offset + 12) : this.buffer.readUInt32BE(offset + 12);

      if (inclLen > 262_144) {
        // Guard against corrupt packet lengths > 256KB
        this.unparsedCount++;
        offset += 16;
        continue;
      }

      if (offset + 16 + inclLen > this.buffer.length) {
        // Wait for more bytes
        break;
      }

      const pktSlice = this.buffer.subarray(offset + 16, offset + 16 + inclLen);
      const subMs = ns ? Math.floor(tsSub / 1_000_000) : Math.floor(tsSub / 1000);
      const timestampMs = tsSec * 1000 + subMs;

      const ev = dissectPacket(pktSlice, this.header.linkType, origLen, timestampMs, this.nextId++);
      if (ev.severity === 'UNKNOWN') this.unparsedCount++;
      onEvent(ev);

      offset += 16 + inclLen;
    }

    if (offset > 0) {
      this.buffer = this.buffer.subarray(offset);
    }
  }

  getUnparsedCount(): number {
    return this.unparsedCount;
  }
}
