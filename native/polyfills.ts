import "react-native-get-random-values";
import { TextDecoder as NativeTextDecoder, TextEncoder as NativeTextEncoder } from "text-encoding";

const scope = globalThis as any;

if (!scope.TextEncoder) scope.TextEncoder = NativeTextEncoder;
if (!scope.TextDecoder) scope.TextDecoder = NativeTextDecoder;
