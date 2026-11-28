import {useShallow} from 'zustand/react/shallow';
import {usePlayer} from '../lib/player';
import {SeekBar} from './SeekBar';
/** Keep frequent progress updates out of the player and Zen layout trees. */
export function PlaybackSeekBar({className}:{className?:string}={}){
 const {position,duration,seek}=usePlayer(useShallow(s=>({position:s.position,duration:s.duration,seek:s.seek})));
 return <SeekBar className={className} position={position} duration={duration} onSeek={seek}/>;
}
