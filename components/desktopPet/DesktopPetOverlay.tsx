import React,{lazy,Suspense} from 'react';
import {readActivePets,usePetReader} from '../../utils/desktopPet/petSubscription';
import {ExternalPetCaptureRuntime} from './ExternalPetCaptureRuntime';
import {ExternalPetNotificationRuntime} from './ExternalPetNotificationRuntime';
import {ExternalPetPortraitRuntime} from './ExternalPetPortraitRuntime';

const Stage=lazy(()=>import('./DesktopPetStage'));
export default function DesktopPetOverlay(){
    const {state}=usePetReader(readActivePets);
    return <>
        <ExternalPetPortraitRuntime state={state}/>
        {state && <>
            <Suspense fallback={null}><Stage state={state}/></Suspense>
            <ExternalPetCaptureRuntime state={state}/>
            <ExternalPetNotificationRuntime state={state}/>
        </>}
    </>;
}
