/**
 * The rows of a CRUDE read-all answer, whatever envelope it came in.
 *
 * Moved unchanged from embeddedGraph's parseInstances (the class-backed configured graph that has always worked), so
 * every component that charts a class's rows reads the same shapes:
 *   {class, data: [rows]}
 *   [{class, data: [rows]}]
 *   [{<className>: [{class, data: [rows]}, ...]}]   the backend's own envelope
 *   [{<className>: [rows]}]
 *   [rows]                                          rows carrying id / _id
 *   {data: [rows]}
 */
export function crudeInstances(data: any, className: string): any[] {
  if (!data) return [];
  if (typeof data === 'object' && !Array.isArray(data) && data.data && data.class) {
    return Array.isArray(data.data) ? data.data : [];
  }
  if (Array.isArray(data)) {
    if (data.length === 1 && data[0]?.data && data[0]?.class) {
      return Array.isArray(data[0].data) ? data[0].data : [];
    }
    if (className && data[0]?.[className]) {
      const classData = data[0][className];
      if (Array.isArray(classData)) {
        if (classData.length > 0 && classData[0]?.data) {
          const instances: any[] = [];
          classData.forEach((ds: any) => {
            if (Array.isArray(ds.data)) instances.push(...ds.data);
          });
          return instances;
        }
        return classData;
      }
    }
    if (data[0]?.id !== undefined || data[0]?._id !== undefined) {
      return data;
    }
  }
  if (data?.data && Array.isArray(data.data)) return data.data;
  return [];
}
