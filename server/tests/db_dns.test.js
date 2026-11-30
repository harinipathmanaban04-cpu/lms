import { resolveMongoUriWithDnsFallback, redactMongoUri } from '../config/db.js';

describe('MongoDB SRV DNS resolution & fallback', () => {
  test('uses direct URI without SRV lookup for standard mongodb:// URIs', async () => {
    const res = await resolveMongoUriWithDnsFallback('mongodb://127.0.0.1:27017/lms');
    expect(res.mode).toBe('direct');
    expect(res.uri).toBe('mongodb://127.0.0.1:27017/lms');
  });

  test('uses system DNS when _mongodb._tcp SRV resolves cleanly', async () => {
    const mockDns = {
      getServers: () => ['192.168.1.1'],
      setServers: () => { throw new Error('should not override system DNS when it works'); },
      promises: {
        resolveSrv: async (name) => {
          expect(name).toBe('_mongodb._tcp.cluster0.example.mongodb.net');
          return [{ name: 'cluster0-shard-00-00.example.mongodb.net', port: 27017 }];
        },
      },
    };
    const res = await resolveMongoUriWithDnsFallback('mongodb+srv://user:pass@cluster0.example.mongodb.net/lms', { dnsModule: mockDns });
    expect(res.mode).toBe('srv-system');
  });

  test('falls back to public DNS (1.1.1.1 / 8.8.8.8) when system DNS times out', async () => {
    let calls = 0;
    let appliedServers = [];
    const mockDns = {
      getServers: () => ['192.168.1.1'],
      setServers: (s) => { appliedServers = s; },
      promises: {
        resolveSrv: async () => {
          calls += 1;
          if (calls === 1) {
            const err = new Error('querySrv ETIMEOUT');
            err.code = 'ETIMEOUT';
            throw err;
          }
          return [{ name: 'cluster0-shard-00-00.example.mongodb.net', port: 27017 }];
        },
      },
    };
    const res = await resolveMongoUriWithDnsFallback('mongodb+srv://user:pass@cluster0.example.mongodb.net/lms', { dnsModule: mockDns });
    expect(res.mode).toBe('srv-public-dns');
    expect(appliedServers).toContain('1.1.1.1');
    expect(appliedServers).toContain('8.8.8.8');
  });

  test('falls back to MONGODB_STANDARD_URI when both system and public DNS fail SRV lookup', async () => {
    const mockDns = {
      getServers: () => ['192.168.1.1'],
      setServers: () => {},
      promises: {
        resolveSrv: async () => {
          const err = new Error('querySrv ETIMEOUT');
          err.code = 'ETIMEOUT';
          throw err;
        },
      },
    };
    const stdUri = 'mongodb://user:pass@shard0:27017,shard1:27017/lms?ssl=true&authSource=admin';
    const res = await resolveMongoUriWithDnsFallback('mongodb+srv://user:pass@cluster0.example.mongodb.net/lms', {
      standardUri: stdUri,
      dnsModule: mockDns,
    });
    expect(res.mode).toBe('standard-uri-fallback');
    expect(res.uri).toBe(stdUri);
  });

  test('throws actionable error without leaking credentials when SRV fails and no standard URI is set', async () => {
    const mockDns = {
      getServers: () => ['192.168.1.1'],
      setServers: () => {},
      promises: {
        resolveSrv: async () => {
          const err = new Error('querySrv ETIMEOUT');
          err.code = 'ETIMEOUT';
          throw err;
        },
      },
    };
    await expect(
      resolveMongoUriWithDnsFallback('mongodb+srv://secretuser:secretpass@cluster0.example.mongodb.net/lms', {
        standardUri: '',
        dnsModule: mockDns,
      })
    ).rejects.toThrow(/MONGODB_STANDARD_URI/);
    expect(redactMongoUri('mongodb+srv://secretuser:secretpass@cluster0.example.mongodb.net/lms')).not.toContain('secretpass');
  });
});
