import mongoose, { Schema , models , model , Document } from 'mongoose';
import bcrypt from 'bcryptjs';
import { timeStamp } from 'node:console';

export interface IUser extends Document {
    username : string,
    email: string,
    password : string,
    comparePassword(candidate: string) : Promise<boolean>
}

const userSchema = new Schema<IUser>(
    {
       username : {
        type : String,
        required : true,
        unique : true,
        trim : true,
       },
       email: {
        type: String,
        required : true,
        unique : true,
        trim : true,
        lowercase: true,
       },
       password :{
        type : String,
        required : true,
        select:false,
       }
    }, 
    {
        timestamps : true
    }
)

//pre save hook
userSchema.pre('save' , async function(next){
    if(!this.isModified("password")) return ;

    const salt : string = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password , salt);
});

userSchema.methods.comparePassword = function(candidate : string){
    return bcrypt.compare(candidate , this.password);
};

export const User: mongoose.Model<IUser> =
  (models.User as mongoose.Model<IUser>) || model<IUser>('User', userSchema);