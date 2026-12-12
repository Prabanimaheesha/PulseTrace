import type { SampleDatasetInfo } from '../types.js';

export const SAMPLE_CATALOG: SampleDatasetInfo[] = [
  {
    id: 'ecommerce-nginx',
    title: 'E-Commerce Nginx Traffic Spike',
    subtitle: '25,000 access log lines with 502 Bad Gateway bursts, checkout latency degradation & DDoS flood',
    format: 'nginx',
    eventCountLabel: '25,000 lines',
    anomalyTag: '502 Burst + DDoS',
    filename: 'ecommerce-nginx-spike.log',
  },
  {
    id: 'microservices-jsonl',
    title: 'Microservices JSONL Trace',
    subtitle: '15,000 structured JSONL spans capturing a cascading DB connection pool timeout',
    format: 'jsonl',
    eventCountLabel: '15,000 lines',
    anomalyTag: 'DB Timeout Cascade',
    filename: 'microservices-trace.jsonl',
  },
  {
    id: 'suspicious-pcap',
    title: 'Suspicious Network Capture',
    subtitle: '5,000 binary Ethernet/IPv4/TCP/UDP packets featuring a stealth SYN flood & port scan',
    format: 'pcap',
    eventCountLabel: '5,000 packets',
    anomalyTag: 'SYN Flood & Scan',
    filename: 'suspicious-capture.pcap',
  },
];
