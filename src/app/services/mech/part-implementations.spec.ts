import { verifyGeneratedPart, GeneratedPart } from './compact-part.service';
import { comparisonLabel, implementationLabel, reproductionLabel, PartImplementationsService } from './part-implementations.service';

describe('implementation evidence and downloads', () => {
  it('never promotes missing or unrecognized evidence to equivalence', () => {
    expect(comparisonLabel()).toBe('Unchecked'); expect(comparisonLabel('passed')).toBe('Unchecked');
    expect(comparisonLabel('stale')).toBe('Stale evidence');
    expect(comparisonLabel('reported-equivalent')).toBe('Reported equivalent');
    expect(reproductionLabel({ reproductions: [{ recipe: 'r1', status: 'recorded-reproduction' }] } as any, 'r2')).toBe('Reproduction not established');
    expect(reproductionLabel({ reproductions: [{ recipe: 'r1', status: 'recorded-reproduction' }] } as any, 'r1')).toContain('this parameter set');
    expect(reproductionLabel({ reproductions: [{ recipe: 'r1', status: 'recorded-solid-reproduction' }] } as any, 'r1')).toBe('Recorded solid reproduction; interfaces not checked');
    expect(implementationLabel({ kind: 'source-cad', authorship: 'reference-fixture' } as any)).toBe('Reference fixture CAD');
  });
  it('rejects asset URLs outside the expected backend route', async () => {
    const http = { get: jasmine.createSpy('get') };
    const service = new PartImplementationsService(http as any, {} as any);
    await expectAsync(service.asset({ id: 'part' } as any, { id: 'cad', download_url: 'https://other/asset', asset: { sha256: 'a'.repeat(64) } } as any)).toBeRejected();
    expect(http.get).not.toHaveBeenCalled();
  });
  it('checks generated file identity and checksum before accepting bytes', async () => {
    const bytes = new Uint8Array([80,75,3,4,1,2,3]);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const sha256 = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
    const result = { ok: true, format: 'fcstd', filename: 'compact-current.FCStd', contentType: 'application/octet-stream',
      contentBase64: btoa(String.fromCharCode(...bytes)), sha256, geometry_revision: 'current',
      verification: { status: 'roundtrip-passed' } } as GeneratedPart;
    expect(await verifyGeneratedPart(result, 'current')).toEqual(bytes);
    await expectAsync(verifyGeneratedPart(result, 'other')).toBeRejected();
    await expectAsync(verifyGeneratedPart({ ...result, sha256: 'a'.repeat(64) }, 'current')).toBeRejected();
    await expectAsync(verifyGeneratedPart({ ...result, filename: '../part.FCStd' }, 'current')).toBeRejected();
  });
});
