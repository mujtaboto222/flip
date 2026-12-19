# Stand-in for the Photo Organizer model, with the same interface (input "image" [1,3,224,224],
# output "logits" [1,10]). Mean colour decides: red → frontal-smile, blue → opg, grey → unsure (Other).
# For pipeline tests only; it is not the real model. Needs: pip install onnx numpy
import hashlib, json, os
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standin')
W = np.zeros((3, 10), dtype=np.float32); W[0, 0] = 4.0; W[2, 9] = 4.0
graph = helper.make_graph(
    [helper.make_node('GlobalAveragePool', ['image'], ['pooled']),
     helper.make_node('Flatten', ['pooled'], ['flat']),
     helper.make_node('Gemm', ['flat', 'W', 'B'], ['logits'])],
    'standin',
    [helper.make_tensor_value_info('image', TensorProto.FLOAT, [1, 3, 224, 224])],
    [helper.make_tensor_value_info('logits', TensorProto.FLOAT, [1, 10])],
    [numpy_helper.from_array(W, 'W'), numpy_helper.from_array(np.zeros(10, np.float32), 'B')])
model = helper.make_model(graph, opset_imports=[helper.make_opsetid('', 13)])
model.ir_version = 8
onnx.checker.check_model(model)
data = model.SerializeToString()
open(os.path.join(HERE, 'photo-type.onnx'), 'wb').write(data)
manifest = {
  'version': 'stand-in', 'file': 'photo-type.onnx', 'sha256': hashlib.sha256(data).hexdigest(),
  'input': 'image', 'output': 'logits', 'size': 224, 'resize': 'stretch',
  'mean': [0.485, 0.456, 0.406], 'std': [0.229, 0.224, 0.225],
  'labels': ['frontal-smile', 'frontal-rest', 'profile', 'upper-occlusal', 'lower-occlusal', 'lateral-right', 'lateral-left', 'frontal', 'lateral-ceph', 'opg'],
  'threshold': 0.6,
}
json.dump(manifest, open(os.path.join(HERE, 'photo-type.json'), 'w'), indent=2)
print('ok', len(data))
