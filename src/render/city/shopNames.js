// Kinds of shop in a look, in the order of their pictures (interiors.js), and what state one is in
export const shopsOf = ({ interiors }) => [...interiors.openAir, ...interiors.glazed];
export const STATES = ['open', 'shut', 'door', 'home'];
