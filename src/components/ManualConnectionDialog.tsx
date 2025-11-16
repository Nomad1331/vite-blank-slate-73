import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { createTheoryConnection } from "@/lib/theories";
import { Theory } from "@/types/database";

interface ManualConnectionDialogProps {
  currentTheoryId: string;
  theories: Theory[];
  onConnectionCreated?: () => void;
}

export function ManualConnectionDialog({
  currentTheoryId,
  theories,
  onConnectionCreated,
}: ManualConnectionDialogProps) {
  const [open, setOpen] = useState(false);
  const [selectedTheoryId, setSelectedTheoryId] = useState<string>("");
  const [strength, setStrength] = useState([0.5]);
  const [reason, setReason] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const { toast } = useToast();

  const availableTheories = theories.filter(t => t.id !== currentTheoryId);

  const handleCreate = async () => {
    if (!selectedTheoryId) {
      toast({
        title: "Error",
        description: "Please select a theory to connect to",
        variant: "destructive",
      });
      return;
    }

    setIsCreating(true);
    try {
      await createTheoryConnection(
        currentTheoryId,
        selectedTheoryId,
        Math.round(strength[0] * 100), // Convert 0-1 to 0-100 integer
        reason || undefined
      );

      toast({
        title: "Success",
        description: "Connection created successfully",
      });

      setOpen(false);
      setSelectedTheoryId("");
      setStrength([0.5]);
      setReason("");
      onConnectionCreated?.();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to create connection",
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Link2 className="h-4 w-4 mr-2" />
          Create Connection
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Create Theory Connection</DialogTitle>
          <DialogDescription>
            Manually link this theory to another one in your network
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="theory">Connect to Theory</Label>
            <Select value={selectedTheoryId} onValueChange={setSelectedTheoryId}>
              <SelectTrigger id="theory">
                <SelectValue placeholder="Select a theory..." />
              </SelectTrigger>
              <SelectContent>
                {availableTheories.map((theory) => (
                  <SelectItem key={theory.id} value={theory.id}>
                    {theory.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="strength">
              Connection Strength: {(strength[0] * 100).toFixed(0)}%
            </Label>
            <Slider
              id="strength"
              min={0}
              max={1}
              step={0.1}
              value={strength}
              onValueChange={setStrength}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="reason">Reason (Optional)</Label>
            <Textarea
              id="reason"
              placeholder="Why are these theories connected?"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isCreating}
          >
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isCreating}>
            {isCreating ? "Creating..." : "Create Connection"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
