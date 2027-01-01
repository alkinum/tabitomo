import 'react-native-get-random-values';
import { registerRootComponent } from 'expo';

import App from './App';
import { installLocale } from './src/locale';
import { installNativeTextModel, mobileTravel } from './src/travel/platform';
import { installMobileTransport } from './src/privacy';

installLocale();
installMobileTransport();
installNativeTextModel();
// Read the journal while the settings load. The trips screen needs both.
void mobileTravel.load();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
