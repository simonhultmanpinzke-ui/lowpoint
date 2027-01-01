# Other people's work in the launch monitor readers

The readers in `src/monitors` are Lowpoint's own code. What the bytes mean was read in the notes of these open projects, and a few fixed messages and the test data come from them:

| What | From | Licence |
| --- | --- | --- |
| Garmin Approach R10 (`r10.js`) | [10over](https://github.com/divotmaker/10over), Copyright (c) 2026 Eric Thill | MIT or Apache-2.0 |
| Square Omni (`square.js`) | [allsquare](https://github.com/divotmaker/allsquare), Copyright (c) 2026 Eric Thill | MIT or Apache-2.0 |
| FlightScope Mevo+ (`flightscope.js`) | [ironsight](https://github.com/divotmaker/ironsight), Copyright (c) 2026 Eric Thill | MIT or Apache-2.0 |
| The FlightScope test data (`test/fixtures/monitors/flightscope.json`, shortened) | ironsight, by way of [EPT LaunchKit](https://github.com/evenpartour/eptlaunchkit), Copyright 2026 Even Par Tour | MIT or Apache-2.0 |
| Nova (`nova.js`) | [nova-developer-guide](https://github.com/OpenLaunchLabs/nova-developer-guide), Open Launch | Apache-2.0 |

Used under the MIT License:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Garmin, Square Golf and FlightScope don't publish how their launch monitors talk and have not approved Lowpoint. Their names say which device is meant and nothing more. What FlightScope sells as its Pro Package is not read.

# Other people's work in the tracking

| What | From | Licence |
| --- | --- | --- |
| The body model (`models/pose_landmarker_heavy.task`, `vendor/mediapipe`) | [MediaPipe](https://github.com/google-ai-edge/mediapipe), Google | Apache-2.0 |
| The third opinion on the arms (`models/joints.wasm`) | [MoveNet Thunder](https://www.kaggle.com/models/google/movenet), Google, by way of [human-models](https://github.com/vladmandic/human-models); its weights are kept in 8 bits here | Apache-2.0 |
