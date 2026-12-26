// Shows a whole topic of the quiz in the 3D view: its layers, and the camera on what fills it.
import { topicView } from '../study/quiz.js'
import { useViewer } from '../viewer/store.js'
import { coveredView } from './covered.js'

export function showTopic(topic) {
  const viewer = useViewer.getState()
  const { ids, hidden } = topicView(viewer.index, topic)
  viewer.showLayers(topic.layers, hidden)
  viewer.sendCamera('frame', { ids, turn: topic.turn, ...coveredView() })
}
