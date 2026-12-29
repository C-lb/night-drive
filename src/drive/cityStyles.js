// What makes each city's streets its own, as data for cityPlan.js. The cities
// are invented; the numbers only borrow the feel of real ones.
//
//   side       the side of the road that cars keep to
//   grid.x     streets that run along Z, spaced along X; grid.z the other way
//     pitch        mean metres between them
//     shift        how far each may sit from its even spacing. 0 is a strict grid.
//                  Keep pitch - 2 * shift at 100 or more: signalling and slowing
//                  down for a turn needs the room
//     avenueEvery  one in this many is an avenue; 1 means all of them
//   street, avenue
//     lanes        each way. A list is picked from evenly, so repeats add weight
//     laneWidth
//     median       half the width of the strip between the two directions
//     shoulder     from the outermost lane to the kerb; on streets, room to park
//     limit        km/h
//   districts  size in metres, and a mix of five drawn from DISTRICTS. A name
//              listed twice covers twice the area

export const DISTRICTS = ['neon', 'offices', 'lowrise', 'elevated'];

export const STYLES = [
  {
    id: 'hongkong', name: 'Hong Kong', side: 'left',
    grid: { x: { pitch: 128, shift: 14, avenueEvery: 4 }, z: { pitch: 142, shift: 18, avenueEvery: 4 } },
    street: { lanes: [1, 1, 1, 2], laneWidth: 3.2, median: 0, shoulder: 2.2, limit: 50 },
    avenue: { lanes: [2, 3], laneWidth: 3.3, median: 0.6, shoulder: 0.8, limit: 60 },
    districts: { size: 800, mix: ['neon', 'neon', 'lowrise', 'offices', 'elevated'] },
  },
  {
    id: 'tokyo', name: 'Tokyo', side: 'left',
    grid: { x: { pitch: 130, shift: 15, avenueEvery: 4 }, z: { pitch: 124, shift: 12, avenueEvery: 5 } },
    street: { lanes: [1], laneWidth: 3.1, median: 0, shoulder: 1.6, limit: 50 },
    avenue: { lanes: [3], laneWidth: 3.3, median: 1, shoulder: 1.2, limit: 60 },
    districts: { size: 800, mix: ['neon', 'neon', 'lowrise', 'offices', 'elevated'] },
  },
  {
    id: 'chongqing', name: 'Chongqing', side: 'right',
    grid: { x: { pitch: 185, shift: 30, avenueEvery: 3 }, z: { pitch: 170, shift: 28, avenueEvery: 3 } },
    street: { lanes: [1, 2, 2], laneWidth: 3.4, median: 0, shoulder: 2.2, limit: 50 },
    avenue: { lanes: [3], laneWidth: 3.5, median: 1.5, shoulder: 1, limit: 60 },
    districts: { size: 900, mix: ['offices', 'elevated', 'neon', 'elevated', 'lowrise'] },
  },
  {
    // Avenues run along Z only, with an occasional wide cross street.
    id: 'newyork', name: 'New York', side: 'right',
    grid: { x: { pitch: 220, shift: 8, avenueEvery: 1 }, z: { pitch: 122, shift: 2, avenueEvery: 6 } },
    street: { lanes: [1], laneWidth: 3.4, median: 0, shoulder: 2.6, limit: 50 },
    avenue: { lanes: [2, 3, 3], laneWidth: 3.4, median: 0.3, shoulder: 2.6, limit: 60 },
    districts: { size: 850, mix: ['neon', 'offices', 'lowrise', 'lowrise', 'elevated'] },
  },
  {
    id: 'sanfrancisco', name: 'San Francisco', side: 'right',
    grid: { x: { pitch: 158, shift: 4, avenueEvery: 5 }, z: { pitch: 126, shift: 4, avenueEvery: 5 } },
    street: { lanes: [1, 1, 1, 2], laneWidth: 3.3, median: 0, shoulder: 2.4, limit: 50 },
    avenue: { lanes: [2], laneWidth: 3.4, median: 0.8, shoulder: 2.2, limit: 60 },
    districts: { size: 850, mix: ['lowrise', 'lowrise', 'neon', 'offices', 'offices'] },
  },
];

export function styleById(id) {
  const style = STYLES.find(s => s.id === id);
  if (!style) throw new Error(`No city style called ${id}`);
  return style;
}
