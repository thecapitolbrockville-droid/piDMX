// The prototype used three.js r147 globals (THREE.OrbitControls etc.). This gives it the same
// shape from the bundled npm copy, so it works offline at the venue.
import * as THREE_CORE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const THREE = { ...THREE_CORE, OrbitControls, TransformControls, RoomEnvironment };
