import { MathShapeGeometryLibraryService } from './math-shape-geometry-library.service';

describe('transient math shape surfaces', () => {
  it('renders supplied geometry without requesting a nonexistent persisted shape', () => {
    const http = { get: jasmine.createSpy('get') };
    const service = new MathShapeGeometryLibraryService(http as any, {} as any);
    service.setTransientSurface('draft-revision', [[0,0,0],[1,0,0],[0,1,0]], [[0,1,2]]);
    const geometry = service.get('draft-revision');
    expect(geometry.getAttribute('position').count).toBe(3);
    expect(http.get).not.toHaveBeenCalled();
    expect(() => service.setTransientSurface('draft-revision', [[0,0,0]], [[0,0,0]])).toThrow();
    service.invalidate('draft-revision'); geometry.dispose();
  });
  it('refuses malformed or out-of-range mesh coordinates and indices', () => {
    const service = new MathShapeGeometryLibraryService({} as any, {} as any);
    expect(() => service.setTransientSurface('bad', [[NaN,0,0]], [[0,0,0]])).toThrow();
    expect(() => service.setTransientSurface('bad', [[0,0,0]], [[0,1,2]])).toThrow();
  });
});
