package {
  import flash.display.*;
  import flash.events.*;
  import flash.external.ExternalInterface;
  import flash.net.URLRequest;
  import flash.geom.Rectangle;
  import flash.utils.getTimer;

  // Compile with Apache Flex mxmlc -static-link-runtime-shared-libraries=true Timeline.as
  [SWF(width="1600",height="900",frameRate="24",backgroundColor="#000000")]
  public class Timeline extends Sprite {
    private var labels:Object = {"物理攻击":"attack","特殊攻击":"sa","属性攻击":"cp",
      "被打":"hited","被暴击":"hited","必杀":"hidemove","个性出场":"appear","变身效果":"transform"};
    private var frames:Object = {};
    private var symbol:MovieClip;
    private var clip:MovieClip;
    private var state:String = "待机";
    private var started:int;
    private var waitingForChild:Boolean;
    private var hit:Boolean;
    private var available:Array = [];
    private var idleLabel:String;

    public function Timeline() {
      stage.scaleMode = StageScaleMode.NO_SCALE;
      stage.align = StageAlign.TOP_LEFT;
      ExternalInterface.addCallback("getAvailableStates", function():Array {return available;});
      ExternalInterface.addCallback("setState", setState);
      ExternalInterface.addCallback("setClip", setClip);
      var loader:Loader = new Loader();
      loader.contentLoaderInfo.addEventListener(Event.COMPLETE, function(event:Event):void {
        var sourceRate:Number = loader.contentLoaderInfo.frameRate;
        if (sourceRate > 0) stage.frameRate = sourceRate;
        var domain:* = loader.contentLoaderInfo.applicationDomain;
        if (domain.hasDefinition("pet")) {
          var PetClass:Class = domain.getDefinition("pet") as Class;
          symbol = new PetClass() as MovieClip;
        } else symbol = loader.content as MovieClip;
        if (!symbol) return;
        addChild(symbol);
        for each(var label:FrameLabel in symbol.currentLabels) frames[label.name]=label.frame;
        symbol.gotoAndStop(1);
        available.push("待机");
        for(var key:String in labels) if(frames[labels[key]]) available.push(key);
        idleLabel = frames.standby ? "standby" : frames["await"] ? "await" : "attack";
        idle();
        placeSymbol();
        // Frame scripts set the hit flag after ENTER_FRAME.
        addEventListener(Event.EXIT_FRAME, tick);
      });
      loader.load(new URLRequest(loaderInfo.parameters.url));
    }
    private function placeSymbol():void {
      var params:Object = loaderInfo.parameters;
      if (!params.preview) {
        symbol.scaleX=symbol.scaleY=Number(params.scaleX);
        symbol.x=Number(params.offsetX);
        symbol.y=Number(params.offsetY);
        return;
      }
      var team:Boolean=params.preview=="team";
      var box:Rectangle=symbol.getBounds(symbol);
      var widthLimit:Number=team ? 560 : stage.stageWidth*0.9;
      var heightLimit:Number=team ? 430 : stage.stageHeight*0.9;
      var unit:Number=Math.min(widthLimit/Math.max(1,box.width),heightLimit/Math.max(1,box.height));
      symbol.scaleX=symbol.scaleY=unit;
      symbol.x=(team ? 415 : stage.stageWidth/2)-(box.x+box.width/2)*unit;
      symbol.y=(team ? 420 : stage.stageHeight/2)-(box.y+box.height/2)*unit;
    }
    private function hasHitFlag():Boolean {
      return clip && clip.hasOwnProperty("hit") && clip["hit"] === 1;
    }
    private function select(label:String):void {
      // A replay can reuse the same child, especially when attack doubles as idle.
      if (hasHitFlag()) clip["hit"] = 0;
      symbol.gotoAndStop(frames[label] || 1);
      // Ruffle can expose the new depth before constructing its MovieClip.
      // Retry on the next frame instead of completing the action immediately.
      started=getTimer();
      waitingForChild=true;
      startChild();
    }
    private function startChild():void {
      clip = symbol.numChildren ? symbol.getChildAt(0) as MovieClip : null;
      if (!clip) return;
      waitingForChild=false;
      started=getTimer();
      if (state=="待机" && idleLabel=="attack") clip.gotoAndStop(1);
      else clip.gotoAndPlay(1);
    }
    private function idle():void {
      state="待机";
      select(idleLabel);
    }
    private function setState(next:String):void { setClip(next,labels[next]); }
    private function setClip(next:String,label:String):void {
      if(next=="待机"){
        if (label && frames.hasOwnProperty(label)) idleLabel=label;
        idle();
        return;
      }
      if (!label || !frames.hasOwnProperty(label)) label=labels[next];
      state=next;
      hit=false;
      select(label);
    }
    private function report(type:String):void {
      ExternalInterface.call("postMessage",{type:type,state:state,instanceId:loaderInfo.parameters.instanceId,duration:getTimer()-started},"*");
    }
    private function tick(event:Event):void {
      if (waitingForChild) {
        startChild();
        if (!clip && getTimer()-started<500) return;
        waitingForChild=false;
      }
      if(state=="待机") return;
      if (!hit && clip && (clip.currentFrameLabel=="hit" || clip.currentFrameLabel=="damage" || hasHitFlag())) {
        hit=true;
        report("hit");
      }
      if (!clip || clip.currentFrame>=clip.totalFrames || getTimer()-started>Math.min(15000,clip.totalFrames*1000/stage.frameRate+250)) {
        report("animationComplete");
        idle();
      }
    }
  }
}
