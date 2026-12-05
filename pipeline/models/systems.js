// The nine body systems of the Z-Anatomy model: Blender collection, id and display name.
// The id names the model files (models/<id>-desktop.glb, models/<id>-phone.glb) and is the
// "system" value of every entry in structures.json.

export const SYSTEMS = [
  { id: 'skeletal', name: 'Skeletal system', collection: '1: Skeletal system' },
  { id: 'insertions', name: 'Muscular insertions', collection: '2: Muscular insertions' },
  { id: 'joints', name: 'Joints', collection: '3: Joints' },
  { id: 'muscular', name: 'Muscular system', collection: '4: Muscular system' },
  { id: 'cardiovascular', name: 'Cardiovascular system', collection: '5: Cardiovascular system' },
  { id: 'lymphoid', name: 'Lymphoid organs', collection: '6: Lymphoid organs' },
  {
    id: 'nervous',
    name: 'Nervous system and sense organs',
    collection: '7: Nervous system & Sense organs',
  },
  { id: 'visceral', name: 'Visceral systems', collection: '8: Visceral systems' },
  { id: 'regions', name: 'Regions of the human body', collection: '9: Regions of human body' },
]

/** Path of a system's model file inside the data repository. */
export function modelPath(id, version) {
  return `models/${id}-${version}.glb`
}
