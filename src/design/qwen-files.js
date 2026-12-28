// Only these browser model assets are accepted by the local server and folder picker.
export const compact={
  id:'onnx-community/Qwen3.5-0.8B-ONNX-OPT',revision:'9a4c21d8f724176b0a7edaaed36303044451886e',
  label:'0.8B',vision:'fp16',
  files:{
    'config.json':2849,'processor_config.json':1300,'generation_config.json':248,
    'preprocessor_config.json':336,'tokenizer_config.json':10069,'tokenizer.json':19226111,
    'onnx/decoder_model_merged_q4f16.onnx':697833,
    'onnx/decoder_model_merged_q4f16.onnx_data':435777536,
    'onnx/embed_tokens_q4f16.onnx':1064,
    'onnx/embed_tokens_q4f16.onnx_data':147005440,
    'onnx/vision_encoder_fp16.onnx':187476,
    'onnx/vision_encoder_fp16.onnx_data':204798464
  }
}
export const expanded={
  id:'onnx-community/Qwen3.5-2B-ONNX-OPT',revision:'ed446636739bf426e73c5a00714fd8e010d36c21',
  label:'2B',vision:'q4f16',
  files:{
    'config.json':2993,'processor_config.json':1300,'generation_config.json':248,
    'preprocessor_config.json':336,'tokenizer_config.json':10069,'tokenizer.json':19226111,
    'onnx/decoder_model_merged_q4f16.onnx':707377,
    'onnx/decoder_model_merged_q4f16.onnx_data':1088892928,
    'onnx/embed_tokens_q4f16.onnx':1064,
    'onnx/embed_tokens_q4f16.onnx_data':294010880,
    'onnx/vision_encoder_q4f16.onnx':394142,
    'onnx/vision_encoder_q4f16.onnx_data':196945920
  }
}
export const sets=[compact,expanded]
